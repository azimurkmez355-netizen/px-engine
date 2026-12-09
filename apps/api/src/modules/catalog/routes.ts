import type { FastifyInstance } from 'fastify';
import { Prisma } from '@prisma/client';
import { z } from 'zod';
import { prisma } from '../../lib/prisma.js';
import { requireOrg } from '../../lib/auth.js';
import { body, idParam, params, query } from '../../lib/http.js';
import { badRequest, notFound } from '../../lib/errors.js';
import { analyzeIdentity } from '../discovery/identity.js';
import { computeEligibility } from '../experiences/eligibility.js';
import { acceptCandidate } from '../discovery/service.js';
import { enqueue } from '../../jobs/queue.js';
import { audit } from '../../lib/audit.js';
import { env } from '../../config/env.js';
import { activeAdapters } from '../sources/registry.js';

const listQuery = z.object({
  storeId: z.string().optional(),
  q: z.string().trim().max(200).optional(),
  brand: z.string().max(100).optional(),
  category: z.string().max(200).optional(),
  stage: z.string().max(40).optional(),
  matchStatus: z.string().max(40).optional(),
  gtin: z.enum(['valid', 'invalid', 'missing']).optional(),
  missing: z.enum(['brand', 'model', 'barcode', 'description', 'images']).optional(),
  hasExperience: z.enum(['yes', 'no']).optional(),
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(25),
  sort: z.enum(['updated', 'name', 'brand']).default('updated'),
});

export function buildWhere(orgId: string, q: z.infer<typeof listQuery>): Prisma.StoreProductWhereInput {
  const and: Prisma.StoreProductWhereInput[] = [{ organizationId: orgId }];
  if (q.storeId) and.push({ storeId: q.storeId });
  if (q.q) {
    and.push({
      OR: [
        { name: { contains: q.q, mode: 'insensitive' } },
        { sku: { contains: q.q, mode: 'insensitive' } },
        { barcode: { contains: q.q } },
        { detectedModel: { contains: q.q, mode: 'insensitive' } },
        { externalId: q.q },
      ],
    });
  }
  if (q.brand) and.push(q.brand === '__none' ? { detectedBrand: null } : { detectedBrand: q.brand });
  if (q.category) and.push({ categoryPath: { has: q.category } });
  if (q.stage) and.push({ pipelineStage: q.stage as never });
  if (q.matchStatus) and.push({ matchStatus: q.matchStatus as never });
  if (q.gtin === 'valid') and.push({ gtinValid: true });
  if (q.gtin === 'invalid') and.push({ gtinValid: false });
  if (q.gtin === 'missing') and.push({ OR: [{ barcode: null }, { barcode: '' }] });
  if (q.missing === 'brand') and.push({ detectedBrand: null });
  if (q.missing === 'model') and.push({ detectedModel: null });
  if (q.missing === 'barcode') and.push({ OR: [{ barcode: null }, { barcode: '' }] });
  if (q.missing === 'description') and.push({ OR: [{ description: null }, { description: '' }] });
  if (q.missing === 'images') and.push({ images: { equals: [] } });
  if (q.hasExperience === 'yes') and.push({ experience: { isNot: null } });
  if (q.hasExperience === 'no') and.push({ experience: { is: null } });
  return { AND: and };
}

export default async function catalogRoutes(app: FastifyInstance) {
  app.get('/products', async (req) => {
    const { orgId } = requireOrg(req, 'products:read');
    const q = query(req, listQuery);
    const where = buildWhere(orgId, q);
    const orderBy: Prisma.StoreProductOrderByWithRelationInput =
      q.sort === 'name' ? { name: 'asc' } : q.sort === 'brand' ? { detectedBrand: 'asc' } : { updatedAt: 'desc' };
    const [total, items] = await Promise.all([
      prisma.storeProduct.count({ where }),
      prisma.storeProduct.findMany({
        where,
        orderBy: [orderBy, { id: 'asc' }],
        skip: (q.page - 1) * q.pageSize,
        take: q.pageSize,
        select: {
          id: true, externalId: true, parentExternalId: true, name: true, sku: true, barcode: true, brandName: true,
          detectedBrand: true, detectedModel: true, gtinValid: true, gtinType: true, categoryPath: true, images: true,
          pipelineStage: true, matchStatus: true, externalStatus: true, missingAtSourceAt: true, updatedAt: true,
          externalUpdatedAt: true, storeId: true, store: { select: { name: true, environment: true } },
          experience: { select: { status: true } },
        },
      }),
    ]);
    return { total, page: q.page, pageSize: q.pageSize, items };
  });

  app.get('/products/facets', async (req) => {
    const { orgId } = requireOrg(req, 'products:read');
    const q = query(req, z.object({ storeId: z.string().optional() }));
    const where: Prisma.StoreProductWhereInput = { organizationId: orgId, ...(q.storeId ? { storeId: q.storeId } : {}) };
    const [brands, stages, matches, cats] = await Promise.all([
      prisma.storeProduct.groupBy({ by: ['detectedBrand'], where, _count: true, orderBy: { _count: { detectedBrand: 'desc' } } }),
      prisma.storeProduct.groupBy({ by: ['pipelineStage'], where, _count: true }),
      prisma.storeProduct.groupBy({ by: ['matchStatus'], where, _count: true }),
      prisma.$queryRaw<Array<{ category: string; count: bigint }>>`
        SELECT c AS category, COUNT(*)::bigint AS count
        FROM "StoreProduct", unnest("categoryPath") AS c
        WHERE "organizationId" = ${orgId} ${q.storeId ? Prisma.sql`AND "storeId" = ${q.storeId}` : Prisma.empty}
        GROUP BY c ORDER BY count DESC LIMIT 200`,
    ]);
    return {
      brands: brands.map((b) => ({ value: b.detectedBrand, count: b._count })),
      stages: stages.map((s) => ({ value: s.pipelineStage, count: s._count })),
      matchStatuses: matches.map((s) => ({ value: s.matchStatus, count: s._count })),
      categories: cats.map((c) => ({ value: c.category, count: Number(c.count) })),
    };
  });

  app.get('/products/:id', async (req) => {
    const { orgId } = requireOrg(req, 'products:read');
    const { id } = params(req, idParam);
    const p = await prisma.storeProduct.findFirst({
      where: { id, organizationId: orgId },
      include: {
        store: { select: { id: true, name: true, domain: true, environment: true } },
        changes: { orderBy: { createdAt: 'desc' }, take: 20 },
        matchCandidates: { orderBy: [{ status: 'asc' }, { score: 'desc' }] },
        experience: true,
        globalProduct: {
          include: {
            facts: { orderBy: [{ key: 'asc' }, { verificationLevel: 'asc' }] },
            assets: true,
            variants: true,
            compatFrom: { include: { to: { select: { id: true, brand: true, model: true } } } },
          },
        },
      },
    });
    if (!p) throw notFound('Ürün');

    const sub = await prisma.subscription.findUnique({ where: { organizationId: orgId }, include: { plan: true } });
    const gp = p.globalProduct;
    const peers = gp?.category
      ? await prisma.globalProduct.count({ where: { category: gp.category, id: { not: gp.id }, facts: { some: {} } } })
      : 0;
    const eligibility = computeEligibility({
      matched: !!gp,
      facts: gp?.facts ?? [],
      assets: gp?.assets ?? [],
      compat: gp?.compatFrom ?? [],
      sameCategoryPeers: peers,
      planFeatures: sub?.plan.features ?? [],
      aiConfigured: !!env.ANTHROPIC_API_KEY,
    });

    // Aynı barkod/SKU ile mağazada başka ürün var mı (kopya tespiti)
    const duplicates = await prisma.storeProduct.findMany({
      where: {
        organizationId: orgId,
        storeId: p.storeId,
        id: { not: p.id },
        OR: [...(p.barcode ? [{ barcode: p.barcode }] : []), ...(p.sku ? [{ sku: p.sku }] : [])],
      },
      select: { id: true, name: true, sku: true, barcode: true },
      take: 10,
    });

    const { raw: _raw, ...rest } = p;
    // Ticari alanlar (fiyat/stok) yalnızca bu firmaya ait yanıtta döner; global veriye taşınmaz.
    return {
      ...rest,
      identity: analyzeIdentity(p),
      eligibility,
      duplicates: p.barcode || p.sku ? duplicates : [],
      sourcesActive: activeAdapters().length,
    };
  });

  app.post('/products/discover', async (req, reply) => {
    const { orgId, userId } = requireOrg(req, 'products:edit');
    const input = body(req, z.object({ ids: z.array(z.string()).min(1).max(500) }));
    const owned = await prisma.storeProduct.findMany({ where: { organizationId: orgId, id: { in: input.ids } }, select: { id: true } });
    if (!owned.length) throw badRequest('Ürün bulunamadı');
    await enqueue({ type: 'discover-products', organizationId: orgId, storeProductIds: owned.map((o) => o.id) });
    await audit({ organizationId: orgId, userId, action: 'discovery.requested', meta: { count: owned.length } });
    return reply.code(202).send({ queued: owned.length, sourcesActive: activeAdapters().length });
  });

  app.get('/matching/queue', async (req) => {
    const { orgId } = requireOrg(req, 'products:read');
    const products = await prisma.storeProduct.findMany({
      where: { organizationId: orgId, matchStatus: 'CANDIDATES_FOUND' },
      take: 100,
      orderBy: { updatedAt: 'desc' },
      select: {
        id: true, name: true, detectedBrand: true, detectedModel: true, barcode: true,
        matchCandidates: { where: { status: 'PROPOSED' }, orderBy: { score: 'desc' } },
      },
    });
    return products;
  });

  app.post('/candidates/:id/accept', async (req) => {
    const { orgId, userId } = requireOrg(req, 'matching:decide');
    const { id } = params(req, idParam);
    const c = await prisma.matchCandidate.findFirst({ where: { id, organizationId: orgId, status: 'PROPOSED' } });
    if (!c) throw notFound('Aday');
    const gp = await acceptCandidate(id, orgId, userId);
    await audit({ organizationId: orgId, userId, action: 'matching.accepted', targetType: 'storeProduct', targetId: c.storeProductId, meta: { globalProductId: gp.id } });
    return { ok: true, globalProductId: gp.id };
  });

  app.post('/candidates/:id/reject', async (req) => {
    const { orgId, userId } = requireOrg(req, 'matching:decide');
    const { id } = params(req, idParam);
    const c = await prisma.matchCandidate.findFirst({ where: { id, organizationId: orgId, status: 'PROPOSED' } });
    if (!c) throw notFound('Aday');
    await prisma.matchCandidate.update({ where: { id }, data: { status: 'REJECTED', decidedById: userId, decidedAt: new Date() } });
    const left = await prisma.matchCandidate.count({ where: { storeProductId: c.storeProductId, status: 'PROPOSED' } });
    if (!left) await prisma.storeProduct.update({ where: { id: c.storeProductId }, data: { matchStatus: 'NO_MATCH', pipelineStage: 'NO_MATCH' } });
    await audit({ organizationId: orgId, userId, action: 'matching.rejected', targetType: 'storeProduct', targetId: c.storeProductId });
    return { ok: true };
  });

  /** Eksik veri raporu: mağaza verisindeki boşluklar (gerçek sayımlar) */
  app.get('/reports/missing-data', async (req) => {
    const { orgId } = requireOrg(req, 'products:read');
    const q = query(req, z.object({ storeId: z.string().optional() }));
    const base: Prisma.StoreProductWhereInput = { organizationId: orgId, ...(q.storeId ? { storeId: q.storeId } : {}) };
    const c = (w: Prisma.StoreProductWhereInput) => prisma.storeProduct.count({ where: { AND: [base, w] } });
    const [total, noBrand, noModel, noBarcode, invalidGtin, noDesc, noImages, notMatched, missingAtSource] = await Promise.all([
      c({}),
      c({ detectedBrand: null }),
      c({ detectedModel: null }),
      c({ OR: [{ barcode: null }, { barcode: '' }] }),
      c({ gtinValid: false }),
      c({ OR: [{ description: null }, { description: '' }] }),
      c({ images: { equals: [] } }),
      c({ globalProductId: null }),
      c({ missingAtSourceAt: { not: null } }),
    ]);
    return {
      total,
      rows: [
        { key: 'brand', label: 'Marka tespit edilemedi', count: noBrand },
        { key: 'model', label: 'Model numarası çıkarılamadı', count: noModel },
        { key: 'barcode', label: 'Barkod yok', count: noBarcode },
        { key: 'invalid_gtin', label: 'Geçersiz / mağaza içi barkod', count: invalidGtin },
        { key: 'description', label: 'Açıklama yok', count: noDesc },
        { key: 'images', label: 'Görsel yok', count: noImages },
        { key: 'not_matched', label: 'Global kayıtla eşleşmedi', count: notMatched },
        { key: 'missing_at_source', label: 'Mağazada artık bulunmuyor', count: missingAtSource },
      ],
    };
  });

  app.get('/changes', async (req) => {
    const { orgId } = requireOrg(req, 'products:read');
    return prisma.storeProductChange.findMany({
      where: { organizationId: orgId },
      orderBy: { createdAt: 'desc' },
      take: 100,
      include: { storeProduct: { select: { id: true, name: true } } },
    });
  });
}

