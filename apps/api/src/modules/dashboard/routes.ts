import type { FastifyInstance } from 'fastify';
import type { Prisma } from '@prisma/client';
import { z } from 'zod';
import { prisma } from '../../lib/prisma.js';
import { requireOrg } from '../../lib/auth.js';
import { query } from '../../lib/http.js';
import { getQueue } from '../../jobs/queue.js';
import { activeAdapters, ADAPTERS } from '../sources/registry.js';
import { advisorConfigured } from '../advisor/service.js';
import { env, inProcessJobs, encryptionConfigured } from '../../config/env.js';
import { createRedis } from '../../lib/redis.js';

let pingClient: ReturnType<typeof createRedis> | null = null;
async function pingRedis() {
  pingClient ??= createRedis();
  return pingClient.ping();
}

export async function systemHealth() {
  const db = await prisma.$queryRaw`SELECT 1`.then(() => true).catch(() => false);
  let redis = false;
  let workers = 0;
  if (inProcessJobs) {
    workers = 1;
  } else if (env.PX_INLINE_JOBS !== '1') {
    try {
      redis = (await pingRedis()) === 'PONG';
      workers = (await getQueue().getWorkers()).length;
    } catch {
      redis = false;
    }
  }
  return {
    database: db,
    redis,
    jobMode: inProcessJobs ? 'in-process' : 'queue',
    encryptionConfigured,
    workers,
    sourcesActive: activeAdapters().length,
    sourcesTotal: ADAPTERS.length,
    aiConfigured: advisorConfigured(),
  };
}

export default async function dashboardRoutes(app: FastifyInstance) {
  app.get('/health', async () => {
    const h = await systemHealth();
    return { ok: h.database, ...h };
  });

  app.get('/dashboard/overview', async (req) => {
    const { orgId } = requireOrg(req, 'analytics:read');
    const q = query(req, z.object({ storeId: z.string().optional(), days: z.coerce.number().int().min(1).max(365).default(30) }));
    const pw: Prisma.StoreProductWhereInput = { organizationId: orgId, ...(q.storeId ? { storeId: q.storeId } : {}) };
    const since = new Date(Date.now() - q.days * 86400_000);
    const c = (w: Prisma.StoreProductWhereInput = {}) => prisma.storeProduct.count({ where: { AND: [pw, w] } });

    const [
      total, identified, knownBrand, matched, pendingReview, missingData, drafts, published, views, recentRuns, topQuestions, stores, brandTop, stageRows, health,
    ] = await Promise.all([
      c(),
      c({ pipelineStage: { not: 'IMPORTED' } }),
      c({ detectedBrand: { not: null } }),
      c({ globalProductId: { not: null } }),
      c({ matchStatus: 'CANDIDATES_FOUND' }),
      c({ OR: [{ detectedBrand: null }, { detectedModel: null }, { barcode: null }, { description: null }] }),
      prisma.experience.count({ where: { organizationId: orgId, status: { in: ['DRAFT', 'IN_REVIEW', 'APPROVED'] }, ...(q.storeId ? { storeProduct: { storeId: q.storeId } } : {}) } }),
      prisma.experience.count({ where: { organizationId: orgId, status: 'PUBLISHED', ...(q.storeId ? { storeProduct: { storeId: q.storeId } } : {}) } }),
      prisma.analyticsEvent.count({ where: { organizationId: orgId, type: 'view', createdAt: { gte: since } } }),
      prisma.syncRun.findMany({
        where: { organizationId: orgId, ...(q.storeId ? { storeId: q.storeId } : {}) },
        orderBy: { queuedAt: 'desc' },
        take: 6,
        include: { store: { select: { name: true, environment: true } } },
      }),
      prisma.analyticsEvent.groupBy({
        by: ['experienceId'],
        where: { organizationId: orgId, type: 'ai_question', createdAt: { gte: since } },
        _count: true,
        orderBy: { _count: { experienceId: 'desc' } },
        take: 5,
      }),
      prisma.store.findMany({ where: { organizationId: orgId }, select: { id: true, name: true, status: true, environment: true, lastSyncAt: true } }),
      prisma.storeProduct.groupBy({
        by: ['detectedBrand'],
        where: { AND: [pw, { detectedBrand: { not: null } }] },
        _count: true,
        orderBy: { _count: { detectedBrand: 'desc' } },
        take: 8,
      }),
      prisma.storeProduct.groupBy({ by: ['pipelineStage'], where: pw, _count: true }),
      systemHealth(),
    ]);

    const topViewed = await prisma.analyticsEvent.groupBy({
      by: ['experienceId'],
      where: { organizationId: orgId, type: 'view', createdAt: { gte: since } },
      _count: true,
      orderBy: { _count: { experienceId: 'desc' } },
      take: 5,
    });
    const expIds = [...new Set([...topViewed, ...topQuestions].map((t) => t.experienceId))];
    const exps = await prisma.experience.findMany({
      where: { id: { in: expIds }, organizationId: orgId },
      include: { storeProduct: { select: { id: true, name: true } } },
    });
    const nameOf = (id: string) => exps.find((e) => e.id === id)?.storeProduct ?? null;

    return {
      metrics: {
        totalProducts: total,
        identified,
        knownBrand,
        matched,
        pendingReview,
        missingData,
        experiencesDraft: drafts,
        experiencesPublished: published,
        views,
        days: q.days,
      },
      stores,
      recentRuns,
      topBrands: brandTop.map((b) => ({ brand: b.detectedBrand, count: b._count })),
      pipeline: stageRows.map((s) => ({ stage: s.pipelineStage, count: s._count })),
      topViewed: topViewed.map((t) => ({ product: nameOf(t.experienceId), count: t._count })),
      topQuestions: topQuestions.map((t) => ({ product: nameOf(t.experienceId), count: t._count })),
      health,
    };
  });

  app.get('/analytics/summary', async (req) => {
    const { orgId } = requireOrg(req, 'analytics:read');
    const q = query(req, z.object({ days: z.coerce.number().int().min(1).max(365).default(30) }));
    const since = new Date(Date.now() - q.days * 86400_000);
    const byType = await prisma.analyticsEvent.groupBy({ by: ['type'], where: { organizationId: orgId, createdAt: { gte: since } }, _count: true });
    const daily = await prisma.$queryRaw<Array<{ day: Date; count: bigint }>>`
      SELECT date_trunc('day', "createdAt") AS day, COUNT(*)::bigint AS count
      FROM "AnalyticsEvent" WHERE "organizationId" = ${orgId} AND type = 'view' AND "createdAt" >= ${since}
      GROUP BY 1 ORDER BY 1`;
    return {
      days: q.days,
      byType: byType.map((b) => ({ type: b.type, count: b._count })),
      dailyViews: daily.map((d) => ({ day: d.day, count: Number(d.count) })),
      conversionTracking: 'NOT_CONNECTED',
    };
  });
}
