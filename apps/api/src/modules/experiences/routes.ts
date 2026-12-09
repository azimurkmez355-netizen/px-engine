import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { prisma } from '../../lib/prisma.js';
import { requireOrg } from '../../lib/auth.js';
import { body, idParam, params } from '../../lib/http.js';
import { AppError, badRequest, notFound } from '../../lib/errors.js';
import { randomToken } from '../../lib/crypto.js';
import { audit } from '../../lib/audit.js';
import { env } from '../../config/env.js';
import { computeEligibility, MODULES } from './eligibility.js';
import { askAdvisor, advisorConfigured } from '../advisor/service.js';

async function eligibilityFor(orgId: string, storeProductId: string) {
  const p = await prisma.storeProduct.findFirstOrThrow({
    where: { id: storeProductId, organizationId: orgId },
    include: { globalProduct: { include: { facts: true, assets: true, compatFrom: true } } },
  });
  const sub = await prisma.subscription.findUnique({ where: { organizationId: orgId }, include: { plan: true } });
  const gp = p.globalProduct;
  const peers = gp?.category ? await prisma.globalProduct.count({ where: { category: gp.category, id: { not: gp.id }, facts: { some: {} } } }) : 0;
  return {
    product: p,
    eligibility: computeEligibility({
      matched: !!gp,
      facts: gp?.facts ?? [],
      assets: gp?.assets ?? [],
      compat: gp?.compatFrom ?? [],
      sameCategoryPeers: peers,
      planFeatures: sub?.plan.features ?? [],
      aiConfigured: advisorConfigured(),
    }),
  };
}

export default async function experienceRoutes(app: FastifyInstance) {
  app.get('/experiences', async (req) => {
    const { orgId } = requireOrg(req, 'products:read');
    return prisma.experience.findMany({
      where: { organizationId: orgId },
      orderBy: { updatedAt: 'desc' },
      include: { storeProduct: { select: { id: true, name: true, detectedBrand: true, detectedModel: true, store: { select: { name: true, environment: true } } } } },
    });
  });

  app.post('/products/:id/experience', async (req, reply) => {
    const { orgId, userId } = requireOrg(req, 'experiences:edit');
    const { id } = params(req, idParam);
    const { product, eligibility } = await eligibilityFor(orgId, id).catch(() => {
      throw notFound('Ürün');
    });
    const existing = await prisma.experience.findUnique({ where: { storeProductId: product.id } });
    if (existing) return existing;
    const available = eligibility.filter((e) => e.status === 'available').map((e) => e.key);
    const exp = await prisma.experience.create({
      data: {
        organizationId: orgId,
        storeProductId: product.id,
        moduleOrder: available,
        publicSlug: randomToken(9).toLowerCase(),
      },
    });
    await prisma.storeProduct.update({ where: { id: product.id }, data: { pipelineStage: 'EXPERIENCE_DRAFT' } });
    await audit({ organizationId: orgId, userId, action: 'experience.created', targetType: 'experience', targetId: exp.id });
    return reply.code(201).send(exp);
  });

  app.patch('/experiences/:id', async (req) => {
    const { orgId, userId } = requireOrg(req, 'experiences:edit');
    const { id } = params(req, idParam);
    const exp = await prisma.experience.findFirst({ where: { id, organizationId: orgId } });
    if (!exp) throw notFound('Deneyim');
    const input = body(
      req,
      z.object({
        moduleOrder: z.array(z.enum(MODULES.map((m) => m.key) as [string, ...string[]])).max(20).optional(),
        theme: z
          .object({
            primaryColor: z.string().regex(/^#[0-9a-fA-F]{6}$/).optional(),
            fontFamily: z.enum(['Inter', 'system', 'Georgia']).optional(),
            buttonStyle: z.enum(['rounded', 'square', 'pill']).optional(),
            layout: z.enum(['stacked', 'tabs']).optional(),
          })
          .optional(),
      }),
    );
    if (input.moduleOrder) {
      const { eligibility } = await eligibilityFor(orgId, exp.storeProductId);
      const bad = input.moduleOrder.filter((k) => eligibility.find((e) => e.key === k)?.status !== 'available');
      if (bad.length) throw badRequest(`Doğrulanmış verisi olmayan modüller eklenemez: ${bad.join(', ')}`);
    }
    const updated = await prisma.experience.update({
      where: { id },
      data: { ...(input.moduleOrder ? { moduleOrder: input.moduleOrder } : {}), ...(input.theme ? { theme: input.theme } : {}) },
    });
    await audit({ organizationId: orgId, userId, action: 'experience.updated', targetType: 'experience', targetId: id });
    return updated;
  });

  app.post('/experiences/:id/status', async (req) => {
    const { orgId, userId, role } = requireOrg(req, 'experiences:edit');
    const { id } = params(req, idParam);
    const { status } = body(req, z.object({ status: z.enum(['DRAFT', 'IN_REVIEW', 'APPROVED', 'PUBLISHED']) }));
    const exp = await prisma.experience.findFirst({ where: { id, organizationId: orgId } });
    if (!exp) throw notFound('Deneyim');
    if ((status === 'APPROVED' || status === 'PUBLISHED') && !['OWNER', 'ADMIN'].includes(role)) {
      throw new AppError(403, 'FORBIDDEN', 'Onaylama ve yayınlama yalnızca sahip ve yöneticiler içindir');
    }
    if (status === 'PUBLISHED') {
      if (exp.status !== 'APPROVED') throw badRequest('Yalnızca onaylanmış deneyimler yayınlanabilir');
      if (!exp.moduleOrder.length) throw badRequest('Yayınlanacak doğrulanmış modül yok');
    }
    const updated = await prisma.experience.update({
      where: { id },
      data: { status, publishedAt: status === 'PUBLISHED' ? new Date() : null },
    });
    if (status === 'PUBLISHED') await prisma.storeProduct.update({ where: { id: exp.storeProductId }, data: { pipelineStage: 'PUBLISHED' } });
    await audit({ organizationId: orgId, userId, action: `experience.status.${status.toLowerCase()}`, targetType: 'experience', targetId: id });
    return updated;
  });

  /**
   * Herkese açık deneyim verisi (mağaza ürün sayfasındaki SDK için).
   * Yalnızca yayınlanmış deneyimler; fiyat/stok gibi ticari alanlar dahil edilmez,
   * yalnızca doğrulanmış ve çelişkisiz bilgiler döner.
   */
  app.get('/public/experiences/:slug', async (req) => {
    const { slug } = params(req, z.object({ slug: z.string().min(4).max(40) }));
    const exp = await prisma.experience.findUnique({
      where: { publicSlug: slug },
      include: { storeProduct: { include: { globalProduct: { include: { facts: true, assets: true } } } } },
    });
    if (!exp || exp.status !== 'PUBLISHED') throw notFound('Deneyim');
    await prisma.analyticsEvent.create({ data: { organizationId: exp.organizationId, experienceId: exp.id, type: 'view' } });
    const gp = exp.storeProduct.globalProduct;
    return {
      product: { name: exp.storeProduct.name, brand: gp?.brand ?? null, model: gp?.model ?? null },
      modules: exp.moduleOrder,
      theme: exp.theme,
      facts: (gp?.facts ?? [])
        .filter((f) => ['MANUFACTURER_OFFICIAL', 'TRUSTED_PROVIDER'].includes(f.verificationLevel) && f.conflictStatus !== 'CONFLICT')
        .map((f) => ({ key: f.key, label: f.label, value: f.value, unit: f.unit, source: f.sourceName, sourceUrl: f.sourceUrl, level: f.verificationLevel, checkedAt: f.checkedAt })),
      assets: (gp?.assets ?? [])
        .filter((a) => a.licenseAllowsRepublish)
        .map((a) => ({ type: a.type, format: a.format, url: a.url, source: a.sourceName, license: a.license, approximate: a.isApproximate })),
    };
  });

  app.post('/products/:id/advisor', { config: { rateLimit: { max: 20, timeWindow: '1 minute' } } }, async (req) => {
    const { orgId } = requireOrg(req, 'products:read');
    const { id } = params(req, idParam);
    const { question } = body(req, z.object({ question: z.string().trim().min(3).max(500) }));
    if (!advisorConfigured()) throw new AppError(503, 'AI_NOT_CONFIGURED', 'AI servisi yapılandırılmadı (ANTHROPIC_API_KEY)');
    const p = await prisma.storeProduct.findFirst({ where: { id, organizationId: orgId }, include: { globalProduct: { include: { facts: true } } } });
    if (!p) throw notFound('Ürün');
    if (!p.globalProduct) throw badRequest('Ürün henüz global bir kayıtla eşleştirilmedi');
    const sub = await prisma.subscription.findUnique({ where: { organizationId: orgId }, include: { plan: true } });
    const limit = (sub?.plan.limits as { aiQuestionsPerMonth?: number | null } | undefined)?.aiQuestionsPerMonth;
    if (typeof limit === 'number') {
      const since = new Date();
      since.setDate(1);
      since.setHours(0, 0, 0, 0);
      const used = await prisma.analyticsEvent.count({ where: { organizationId: orgId, type: 'ai_question', createdAt: { gte: since } } });
      if (used >= limit) throw new AppError(429, 'AI_LIMIT', 'Aylık AI soru limitine ulaşıldı');
    }
    const result = await askAdvisor({ brand: p.globalProduct.brand, model: p.globalProduct.model }, p.globalProduct.facts, question);
    const exp = await prisma.experience.findUnique({ where: { storeProductId: p.id } });
    await prisma.analyticsEvent.create({
      data: { organizationId: orgId, experienceId: exp?.id ?? 'panel-preview', type: 'ai_question', meta: { question, insufficient: result.insufficient } },
    });
    return result;
  });

  app.get('/products/:id/eligibility', async (req) => {
    const { orgId } = requireOrg(req, 'products:read');
    const { id } = params(req, idParam);
    const { eligibility } = await eligibilityFor(orgId, id).catch(() => {
      throw notFound('Ürün');
    });
    return eligibility;
  });

  void env;
}
