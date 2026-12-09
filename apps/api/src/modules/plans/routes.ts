import type { FastifyInstance } from 'fastify';
import { prisma } from '../../lib/prisma.js';
import { requireOrg } from '../../lib/auth.js';

export default async function planRoutes(app: FastifyInstance) {
  app.get('/plans', async () => {
    const plans = await prisma.plan.findMany({ where: { isActive: true }, orderBy: { sortOrder: 'asc' } });
    return plans.map((p) => ({ ...p, priceMonthly: p.priceMonthly?.toString() ?? null }));
  });

  app.get('/billing/subscription', async (req) => {
    const { orgId } = requireOrg(req, 'billing:read');
    const sub = await prisma.subscription.findUnique({ where: { organizationId: orgId }, include: { plan: true } });
    const [products, stores, users] = await Promise.all([
      prisma.storeProduct.count({ where: { organizationId: orgId } }),
      prisma.store.count({ where: { organizationId: orgId } }),
      prisma.membership.count({ where: { organizationId: orgId } }),
    ]);
    const since = new Date();
    since.setDate(1);
    since.setHours(0, 0, 0, 0);
    const aiQuestions = await prisma.analyticsEvent.count({ where: { organizationId: orgId, type: 'ai_question', createdAt: { gte: since } } });
    return {
      subscription: sub ? { ...sub, plan: { ...sub.plan, priceMonthly: sub.plan.priceMonthly?.toString() ?? null } } : null,
      usage: { products, stores, users, aiQuestions },
      paymentProvider: 'NOT_CONFIGURED',
    };
  });
}
