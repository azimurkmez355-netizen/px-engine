import type { FastifyInstance } from 'fastify';
import { prisma } from '../../lib/prisma.js';
import { requireOrg } from '../../lib/auth.js';
import { ADAPTERS } from './registry.js';
import { LEVEL_LABEL } from '../verification/service.js';

export default async function sourceRoutes(app: FastifyInstance) {
  app.get('/sources', async (req) => {
    requireOrg(req, 'products:read');
    const rows = await prisma.dataSource.findMany({ orderBy: { name: 'asc' }, include: { _count: { select: { facts: true } } } });
    return rows.map((r) => {
      const a = ADAPTERS.find((x) => x.key === r.key);
      return { ...r, requirement: a?.requirement ?? null, verificationLevel: a?.verificationLevel ?? null, factCount: r._count.facts };
    });
  });

  /**
   * Global ürün veritabanı. Global kayıtlar paylaşılabilir ortak bilgidir; burada yalnızca
   * bu firmanın ürünleriyle eşleşmiş kayıtlar ve toplam sayı gösterilir. Ticari veri içermez.
   */
  app.get('/global-products', async (req) => {
    const { orgId } = requireOrg(req, 'products:read');
    const [total, linked] = await Promise.all([
      prisma.globalProduct.count(),
      prisma.globalProduct.findMany({
        where: { storeProducts: { some: { organizationId: orgId } } },
        take: 200,
        orderBy: { updatedAt: 'desc' },
        select: {
          id: true, brand: true, model: true, manufacturerCode: true, gtins: true, category: true, updatedAt: true,
          _count: { select: { facts: true, assets: true, variants: true } },
        },
      }),
    ]);
    return { total, linked };
  });

  /** Doğrulama özeti: yalnızca bu firmanın eşleştirdiği global ürünlere ait bilgiler */
  app.get('/verification/summary', async (req) => {
    const { orgId } = requireOrg(req, 'products:read');
    const gpIds = (
      await prisma.storeProduct.findMany({ where: { organizationId: orgId, globalProductId: { not: null } }, select: { globalProductId: true }, distinct: ['globalProductId'] })
    ).map((x) => x.globalProductId!);
    const [byLevel, conflicts] = await Promise.all([
      prisma.fact.groupBy({ by: ['verificationLevel'], where: { globalProductId: { in: gpIds } }, _count: true }),
      prisma.fact.findMany({
        where: { globalProductId: { in: gpIds }, conflictStatus: 'CONFLICT' },
        include: { globalProduct: { select: { brand: true, model: true } } },
        orderBy: [{ globalProductId: 'asc' }, { key: 'asc' }],
        take: 200,
      }),
    ]);
    return {
      matchedGlobalProducts: gpIds.length,
      levels: Object.entries(LEVEL_LABEL).map(([level, label]) => ({
        level,
        label,
        count: byLevel.find((b) => b.verificationLevel === level)?._count ?? 0,
      })),
      conflicts,
    };
  });
}
