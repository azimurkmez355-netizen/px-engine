import type { Prisma, StoreProduct } from '@prisma/client';
import { prisma } from '../../lib/prisma.js';
import { analyzeIdentity, keyOf } from './identity.js';
import { activeAdapters, getAdapter } from '../sources/registry.js';
import type { SourceCandidate } from '../sources/types.js';
import { recordFacts } from '../verification/service.js';
import { logger } from '../../lib/logger.js';

/** Mağaza ürününün kimlik analizini yapar ve kaydeder. Harici çağrı yapmaz. */
export async function identifyProduct(p: StoreProduct) {
  const r = analyzeIdentity(p);
  await prisma.storeProduct.update({
    where: { id: p.id },
    data: {
      detectedBrand: r.detectedBrand,
      detectedModel: r.detectedModel,
      gtin: r.gtin?.normalized ?? null,
      gtinType: r.gtin?.kind ?? null,
      gtinValid: r.gtin ? r.gtin.checksumValid && !r.gtin.restrictedCirculation : null,
      identityNotes: r.notes,
      pipelineStage: p.pipelineStage === 'IMPORTED' && r.identifiable ? 'IDENTIFIED' : p.pipelineStage,
    },
  });
  return r;
}

export function scoreCandidate(c: SourceCandidate, id: ReturnType<typeof analyzeIdentity>) {
  const signals: Record<string, boolean> = {
    gtinExact: !!id.gtin?.normalized && c.gtins.some((g) => g.padStart(14, '0') === id.gtin!.normalized!.padStart(14, '0')),
    brandMatch: !!id.detectedBrand && !!c.brand && keyOf(c.brand) === keyOf(id.detectedBrand),
    modelMatch:
      !!id.detectedModel &&
      [c.model, c.manufacturerCode].some((m) => m && keyOf(m).includes(keyOf(id.detectedModel!))),
    orderNumberMatch: !!id.orderNumber && !!c.manufacturerCode && keyOf(c.manufacturerCode) === keyOf(id.orderNumber),
  };
  const score =
    (signals.gtinExact ? 0.55 : 0) +
    (signals.brandMatch ? 0.15 : 0) +
    (signals.modelMatch ? 0.15 : 0) +
    (signals.orderNumberMatch ? 0.15 : 0);
  return { score: Math.round(score * 100) / 100, signals };
}

/**
 * Global eşleştirme: yalnızca yapılandırılmış (erişim izni olan) kaynaklar sorgulanır.
 * - Hiç kaynak yoksa: NO_SOURCE_AVAILABLE (sahte eşleşme üretilmez)
 * - Tek aday + GTIN birebir + marka eşleşmesi: otomatik eşleştirilir
 * - Aksi halde adaylar kullanıcı onayına sunulur (MATCH_REVIEW)
 */
export async function discoverProduct(storeProductId: string, organizationId: string) {
  const p = await prisma.storeProduct.findFirstOrThrow({ where: { id: storeProductId, organizationId } });
  const id = await identifyProduct(p);
  const adapters = activeAdapters();

  if (!adapters.length) {
    await prisma.storeProduct.update({ where: { id: p.id }, data: { matchStatus: 'NO_SOURCE_AVAILABLE' } });
    return { status: 'NO_SOURCE_AVAILABLE' as const, candidates: 0 };
  }
  if (!id.identifiable) {
    await prisma.storeProduct.update({ where: { id: p.id }, data: { matchStatus: 'NO_MATCH', pipelineStage: 'NO_MATCH' } });
    return { status: 'NOT_IDENTIFIABLE' as const, candidates: 0 };
  }

  await prisma.matchCandidate.deleteMany({ where: { storeProductId: p.id, status: 'PROPOSED' } });
  const all: Array<{ c: SourceCandidate; key: string; score: number; signals: Record<string, boolean> }> = [];
  for (const a of adapters) {
    try {
      const res = await a.search({
        brand: id.detectedBrand,
        model: id.detectedModel,
        gtin: id.gtin?.checksumValid && !id.gtin.restrictedCirculation ? id.gtin.normalized : null,
        orderNumber: id.orderNumber,
        locale: 'tr',
      });
      for (const c of res) all.push({ c, key: a.key, ...scoreCandidate(c, id) });
      await prisma.dataSource.update({ where: { key: a.key }, data: { lastCheckedAt: new Date(), lastError: null, accessStatus: 'ACTIVE' } });
    } catch (e) {
      logger.warn({ source: a.key, err: (e as Error).message }, 'source search failed');
      await prisma.dataSource.update({
        where: { key: a.key },
        data: { lastCheckedAt: new Date(), lastError: (e as Error).message.slice(0, 300), accessStatus: 'ERROR' },
      });
    }
  }

  const relevant = all.filter((x) => x.score >= 0.3).sort((a, b) => b.score - a.score);
  if (!relevant.length) {
    await prisma.storeProduct.update({ where: { id: p.id }, data: { matchStatus: 'NO_MATCH', pipelineStage: 'NO_MATCH' } });
    return { status: 'NO_MATCH' as const, candidates: 0 };
  }

  const created = [];
  for (const x of relevant.slice(0, 10)) {
    created.push(
      await prisma.matchCandidate.create({
        data: {
          organizationId,
          storeProductId: p.id,
          sourceKey: x.key,
          title: x.c.title,
          brand: x.c.brand,
          model: x.c.model,
          gtin: x.c.gtins[0] ?? null,
          region: x.c.region,
          score: x.score,
          signals: { ...x.signals, payload: x.c } as unknown as Prisma.InputJsonValue,
        },
      }),
    );
  }

  const top = relevant[0]!;
  if (relevant.length === 1 && top.signals.gtinExact && top.signals.brandMatch) {
    await acceptCandidate(created[0]!.id, organizationId, null);
    return { status: 'MATCHED' as const, candidates: 1 };
  }
  await prisma.storeProduct.update({
    where: { id: p.id },
    data: { matchStatus: 'CANDIDATES_FOUND', pipelineStage: 'MATCH_REVIEW' },
  });
  return { status: 'CANDIDATES_FOUND' as const, candidates: created.length };
}

/** Bir eşleşme adayını onaylar: global ürünü oluşturur/bulur, kaynaklı bilgileri kaydeder. */
export async function acceptCandidate(candidateId: string, organizationId: string, userId: string | null) {
  const cand = await prisma.matchCandidate.findFirstOrThrow({ where: { id: candidateId, organizationId } });
  const payload = (cand.signals as { payload?: SourceCandidate }).payload;
  if (!payload) throw new Error('Aday verisi eksik');
  const adapter = getAdapter(cand.sourceKey);
  const brand = payload.brand ?? cand.brand ?? 'Bilinmeyen';
  const model = payload.manufacturerCode ?? payload.model ?? cand.model ?? cand.title;

  const gp = await prisma.globalProduct.upsert({
    where: { brandKey_modelKey: { brandKey: keyOf(brand), modelKey: keyOf(model) } },
    create: {
      brand,
      brandKey: keyOf(brand),
      model,
      modelKey: keyOf(model),
      manufacturerCode: payload.manufacturerCode,
      gtins: payload.gtins,
      category: payload.category,
    },
    update: {},
  });
  const source = await prisma.dataSource.findUnique({ where: { key: cand.sourceKey } });
  await recordFacts(
    gp.id,
    payload.facts.map((f) => ({ ...f })),
    {
      sourceId: source?.id ?? null,
      sourceName: source?.name ?? cand.sourceKey,
      sourceType: source?.kind ?? 'LICENSED_PROVIDER',
      sourceUrl: payload.sourceUrl,
      level: adapter?.verificationLevel ?? 'TRUSTED_PROVIDER',
    },
  );
  for (const a of payload.assets) {
    const exists = await prisma.asset.findFirst({ where: { globalProductId: gp.id, url: a.url } });
    if (!exists) {
      await prisma.asset.create({
        data: {
          globalProductId: gp.id,
          type: a.type,
          format: a.format,
          url: a.url,
          sourceName: source?.name ?? cand.sourceKey,
          sourceUrl: payload.sourceUrl,
          license: a.license,
          licenseAllowsRepublish: a.licenseAllowsRepublish,
          verificationLevel: adapter?.verificationLevel ?? 'TRUSTED_PROVIDER',
        },
      });
    }
  }
  await prisma.$transaction([
    prisma.matchCandidate.update({ where: { id: cand.id }, data: { status: 'ACCEPTED', decidedById: userId, decidedAt: new Date(), globalProductId: gp.id } }),
    prisma.matchCandidate.updateMany({
      where: { storeProductId: cand.storeProductId, status: 'PROPOSED', id: { not: cand.id } },
      data: { status: 'REJECTED', decidedById: userId, decidedAt: new Date() },
    }),
    prisma.storeProduct.update({
      where: { id: cand.storeProductId },
      data: { globalProductId: gp.id, matchStatus: 'MATCHED', pipelineStage: 'MATCHED' },
    }),
  ]);
  return gp;
}
