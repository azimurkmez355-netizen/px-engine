import type { Prisma } from '@prisma/client';
import { prisma } from '../../lib/prisma.js';
import { logger, scrubSecrets } from '../../lib/logger.js';
import { notify } from '../../lib/audit.js';
import { IdeasoftClient } from './client.js';
import { IdeasoftError } from './errors.js';
import { contentHash, diffFields, mapIdeasoftProduct, type NormalizedProduct } from './mapper.js';
import { ideasoftConfig } from './config.js';
import { identifyProduct } from '../discovery/service.js';

const MAX_PAGES = 5000;

function toData(n: NormalizedProduct) {
  return {
    parentExternalId: n.parentExternalId,
    name: n.name,
    fullName: n.fullName,
    sku: n.sku,
    barcode: n.barcode,
    brandName: n.brandName,
    brandExternalId: n.brandExternalId,
    categoryPath: n.categoryPath,
    description: n.description,
    price: n.price,
    currency: n.currency,
    stockAmount: n.stockAmount,
    externalStatus: n.externalStatus,
    images: n.images as unknown as Prisma.InputJsonValue,
    presentFields: n.presentFields,
    externalCreatedAt: n.externalCreatedAt,
    externalUpdatedAt: n.externalUpdatedAt,
  };
}

/**
 * Bir senkronizasyon çalıştırmasını yürütür. Yalnızca okuma yapar; mağazaya hiçbir şey yazmaz.
 * - Ürünler (storeId, externalId) ile tekilleştirilir → kopya oluşmaz.
 * - İçerik özeti değişmeyen ürünler yalnızca "görüldü" olarak işaretlenir.
 * - Değişen alanlar StoreProductChange olarak kaydedilir.
 * - Tam ve hatasız bir çalıştırmadan sonra kaynakta bulunmayan ürünler silinmez, işaretlenir.
 */
export async function runSync(syncRunId: string, deps: { client?: IdeasoftClient } = {}) {
  const run = await prisma.syncRun.findUniqueOrThrow({ where: { id: syncRunId }, include: { store: true } });
  if (run.status !== 'QUEUED') return run;
  const startedAt = new Date();
  await prisma.syncRun.update({ where: { id: run.id }, data: { status: 'RUNNING', startedAt } });

  const client = deps.client ?? (await IdeasoftClient.forStore(run.storeId));
  const counters = { created: 0, updated: 0, unchanged: 0, failed: 0, pagesFetched: 0 };
  let totalReported: number | null = null;
  const touched: string[] = [];

  try {
    let seen = 0;
    for (let page = 1; page <= MAX_PAGES; page++) {
      const current = await prisma.syncRun.findUnique({ where: { id: run.id }, select: { status: true } });
      if (current?.status === 'CANCELED') return finish('CANCELED');

      const { items, total } = await client.listProducts(page);
      if (total !== null) totalReported = total;
      else if (page === 1) totalReported = await client.countProducts();
      counters.pagesFetched++;
      seen += items.length;

      const mapped: NormalizedProduct[] = [];
      const errors: Array<{ externalId: string | null; message: string }> = [];
      for (const raw of items) {
        try {
          mapped.push(mapIdeasoftProduct(raw));
        } catch (e) {
          counters.failed++;
          errors.push({ externalId: raw.id ? String(raw.id) : null, message: (e as Error).message });
        }
      }

      const existing = await prisma.storeProduct.findMany({
        where: { storeId: run.storeId, externalId: { in: mapped.map((m) => m.externalId) } },
      });
      const byExt = new Map(existing.map((e) => [e.externalId, e]));

      for (const n of mapped) {
        const hash = contentHash(n);
        const prev = byExt.get(n.externalId);
        try {
          if (!prev) {
            const created = await prisma.storeProduct.create({
              data: {
                organizationId: run.organizationId,
                storeId: run.storeId,
                externalId: n.externalId,
                ...toData(n),
                raw: n as unknown as Prisma.InputJsonValue,
                contentHash: hash,
                lastSeenAt: new Date(),
              },
            });
            touched.push(created.id);
            counters.created++;
          } else if (prev.contentHash === hash) {
            await prisma.storeProduct.update({
              where: { id: prev.id },
              data: { lastSeenAt: new Date(), missingAtSourceAt: null, presentFields: n.presentFields },
            });
            counters.unchanged++;
          } else {
            const changed = diffFields(prev as unknown as Record<string, unknown>, n);
            const pick = (o: Record<string, unknown>) => Object.fromEntries(changed.map((k) => [k, o[k] ?? null]));
            await prisma.$transaction([
              prisma.storeProduct.update({
                where: { id: prev.id },
                data: { ...toData(n), raw: n as unknown as Prisma.InputJsonValue, contentHash: hash, lastSeenAt: new Date(), missingAtSourceAt: null },
              }),
              prisma.storeProductChange.create({
                data: {
                  organizationId: run.organizationId,
                  storeProductId: prev.id,
                  syncRunId: run.id,
                  changedFields: changed,
                  before: JSON.parse(JSON.stringify(pick(prev as unknown as Record<string, unknown>))),
                  after: JSON.parse(JSON.stringify(pick(n as unknown as Record<string, unknown>))),
                },
              }),
            ]);
            touched.push(prev.id);
            counters.updated++;
          }
        } catch (e) {
          counters.failed++;
          errors.push({ externalId: n.externalId, message: (e as Error).message.slice(0, 300) });
        }
      }

      if (errors.length) {
        await prisma.syncRunError.createMany({ data: errors.map((er) => ({ syncRunId: run.id, ...er })) });
      }
      await prisma.syncRun.update({ where: { id: run.id }, data: { ...counters, totalReported } });

      const pageSize = ideasoftConfig.pageSize;
      if (items.length < pageSize) break;
      if (totalReported !== null && seen >= totalReported) break;
    }

    // Tam senkronizasyon tamamlandı: kaynakta artık görünmeyen ürünleri işaretle
    const missing = await prisma.storeProduct.updateMany({
      where: { storeId: run.storeId, lastSeenAt: { lt: startedAt }, missingAtSourceAt: null },
      data: { missingAtSourceAt: new Date() },
    });

    // Yeni/değişen ürünler için kimlik analizi (harici çağrı yok)
    for (const id of touched) {
      const p = await prisma.storeProduct.findUnique({ where: { id } });
      if (p) await identifyProduct(p);
    }

    await prisma.store.update({
      where: { id: run.storeId },
      data: { status: 'CONNECTED', lastSyncAt: new Date(), lastErrorCode: null, lastErrorMessage: null, lastErrorAt: null },
    });
    const status = counters.failed > 0 ? 'PARTIAL' : 'SUCCEEDED';
    const result = await finish(status, { markedMissing: missing.count });
    await notify(
      run.organizationId,
      status === 'SUCCEEDED' ? 'SUCCESS' : 'WARNING',
      `${run.store.name} senkronizasyonu ${status === 'SUCCEEDED' ? 'tamamlandı' : 'kısmen tamamlandı'}`,
      `${counters.created} yeni, ${counters.updated} güncellenen, ${counters.unchanged} değişmeyen, ${counters.failed} hatalı ürün.`,
      `/integrations/ideasoft`,
    );
    return result;
  } catch (e) {
    const err = e instanceof IdeasoftError ? e : new IdeasoftError('UPSTREAM_ERROR', (e as Error).message);
    logger.error({ syncRunId: run.id, code: err.code }, 'sync failed');
    const message = scrubSecrets(err.message);
    const blocking = ['AUTH_INVALID', 'AUTH_EXPIRED', 'PERMISSION_DENIED', 'NOT_CONNECTED'].includes(err.code);
    await prisma.store.update({
      where: { id: run.storeId },
      data: {
        ...(blocking ? { status: 'ERROR' as const } : {}),
        lastErrorCode: err.code,
        lastErrorMessage: message,
        lastErrorAt: new Date(),
      },
    });
    await notify(run.organizationId, 'ERROR', `${run.store.name} senkronizasyonu başarısız`, message, `/integrations/ideasoft`);
    return finish('FAILED', { errorCode: err.code, errorMessage: message });
  }

  async function finish(status: 'SUCCEEDED' | 'PARTIAL' | 'FAILED' | 'CANCELED', extra: Prisma.SyncRunUpdateInput = {}) {
    return prisma.syncRun.update({
      where: { id: run.id },
      data: { status, finishedAt: new Date(), ...counters, totalReported, ...extra },
    });
  }
}
