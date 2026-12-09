import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { Role } from '@prisma/client';
import { prisma } from '../../lib/prisma.js';
import { requireOrg } from '../../lib/auth.js';
import { body, idParam, params, query } from '../../lib/http.js';
import { badRequest, conflict, forbidden, notFound } from '../../lib/errors.js';
import { ROLE_RANK } from '../../lib/rbac.js';
import { hashToken, randomToken } from '../../lib/crypto.js';
import { audit } from '../../lib/audit.js';
import { env } from '../../config/env.js';

export default async function orgRoutes(app: FastifyInstance) {
  app.get('/org', async (req) => {
    const { orgId } = requireOrg(req, 'org:read');
    return prisma.organization.findUniqueOrThrow({
      where: { id: orgId },
      select: { id: true, name: true, slug: true, createdAt: true, brandSettings: true },
    });
  });

  app.patch('/org', async (req) => {
    const { orgId, userId } = requireOrg(req, 'org:update');
    const input = body(req, z.object({ name: z.string().trim().min(2).max(120) }));
    const org = await prisma.organization.update({ where: { id: orgId }, data: { name: input.name } });
    await audit({ organizationId: orgId, userId, action: 'org.updated', meta: { name: input.name } });
    return { id: org.id, name: org.name, slug: org.slug };
  });

  app.get('/org/members', async (req) => {
    const { orgId } = requireOrg(req, 'members:read');
    const [members, invitations] = await Promise.all([
      prisma.membership.findMany({
        where: { organizationId: orgId },
        select: {
          id: true,
          role: true,
          createdAt: true,
          user: { select: { id: true, name: true, email: true, lastLoginAt: true } },
        },
        orderBy: { createdAt: 'asc' },
      }),
      prisma.invitation.findMany({
        where: { organizationId: orgId, acceptedAt: null, revokedAt: null, expiresAt: { gt: new Date() } },
        select: { id: true, email: true, role: true, expiresAt: true, createdAt: true },
        orderBy: { createdAt: 'desc' },
      }),
    ]);
    return { members, invitations };
  });

  app.post('/org/invitations', async (req, reply) => {
    const { orgId, userId, role } = requireOrg(req, 'members:manage');
    const input = body(
      req,
      z.object({ email: z.string().trim().toLowerCase().email(), role: z.nativeEnum(Role) }),
    );
    if (ROLE_RANK[input.role] > ROLE_RANK[role] || input.role === 'OWNER') {
      throw forbidden('Bu rolü atama yetkiniz yok');
    }
    const existing = await prisma.membership.findFirst({
      where: { organizationId: orgId, user: { email: input.email } },
    });
    if (existing) throw conflict('Bu kullanıcı zaten firmanın üyesi');

    const token = randomToken();
    const inv = await prisma.invitation.create({
      data: {
        organizationId: orgId,
        email: input.email,
        role: input.role,
        tokenHash: hashToken(token),
        invitedById: userId,
        expiresAt: new Date(Date.now() + 7 * 24 * 3600 * 1000),
      },
    });
    await audit({ organizationId: orgId, userId, action: 'members.invited', meta: { email: input.email, role: input.role } });
    // E-posta sağlayıcısı henüz yapılandırılmadığı için bağlantı yalnızca davet eden kişiye bir kez döner.
    return reply.code(201).send({
      id: inv.id,
      inviteUrl: `${env.APP_URL}/invite/${token}`,
      emailDelivery: 'NOT_CONFIGURED',
    });
  });

  app.delete('/org/invitations/:id', async (req) => {
    const { orgId, userId } = requireOrg(req, 'members:manage');
    const { id } = params(req, idParam);
    const r = await prisma.invitation.updateMany({
      where: { id, organizationId: orgId, acceptedAt: null },
      data: { revokedAt: new Date() },
    });
    if (!r.count) throw notFound('Davet');
    await audit({ organizationId: orgId, userId, action: 'members.invitation_revoked', targetId: id });
    return { ok: true };
  });

  app.patch('/org/members/:id', async (req) => {
    const { orgId, userId, role } = requireOrg(req, 'members:manage');
    const { id } = params(req, idParam);
    const input = body(req, z.object({ role: z.nativeEnum(Role) }));
    const m = await prisma.membership.findFirst({ where: { id, organizationId: orgId } });
    if (!m) throw notFound('Üye');
    if (m.userId === userId) throw badRequest('Kendi rolünüzü değiştiremezsiniz');
    if (ROLE_RANK[m.role] >= ROLE_RANK[role] && role !== 'OWNER') throw forbidden();
    if (ROLE_RANK[input.role] > ROLE_RANK[role]) throw forbidden('Bu rolü atama yetkiniz yok');
    if (m.role === 'OWNER' && input.role !== 'OWNER') {
      const owners = await prisma.membership.count({ where: { organizationId: orgId, role: 'OWNER' } });
      if (owners <= 1) throw badRequest('Firmanın en az bir sahibi olmalı');
    }
    await prisma.membership.update({ where: { id }, data: { role: input.role } });
    await audit({ organizationId: orgId, userId, action: 'members.role_changed', targetId: m.userId, meta: { from: m.role, to: input.role } });
    return { ok: true };
  });

  app.delete('/org/members/:id', async (req) => {
    const { orgId, userId, role } = requireOrg(req, 'members:manage');
    const { id } = params(req, idParam);
    const m = await prisma.membership.findFirst({ where: { id, organizationId: orgId } });
    if (!m) throw notFound('Üye');
    if (m.userId === userId) throw badRequest('Kendinizi firmadan çıkaramazsınız');
    if (ROLE_RANK[m.role] >= ROLE_RANK[role] && role !== 'OWNER') throw forbidden();
    if (m.role === 'OWNER') {
      const owners = await prisma.membership.count({ where: { organizationId: orgId, role: 'OWNER' } });
      if (owners <= 1) throw badRequest('Firmanın en az bir sahibi olmalı');
    }
    await prisma.membership.delete({ where: { id } });
    await prisma.session.updateMany({ where: { userId: m.userId, organizationId: orgId }, data: { organizationId: null } });
    await audit({ organizationId: orgId, userId, action: 'members.removed', targetId: m.userId });
    return { ok: true };
  });

  app.get('/org/audit-log', async (req) => {
    const { orgId } = requireOrg(req, 'audit:read');
    const q = query(req, z.object({ limit: z.coerce.number().min(1).max(200).default(50) }));
    return prisma.auditLog.findMany({
      where: { organizationId: orgId },
      orderBy: { createdAt: 'desc' },
      take: q.limit,
    });
  });

  app.get('/org/notifications', async (req) => {
    const { orgId } = requireOrg(req, 'org:read');
    const [items, unread] = await Promise.all([
      prisma.notification.findMany({ where: { organizationId: orgId }, orderBy: { createdAt: 'desc' }, take: 50 }),
      prisma.notification.count({ where: { organizationId: orgId, readAt: null } }),
    ]);
    return { items, unread };
  });

  app.post('/org/notifications/read-all', async (req) => {
    const { orgId } = requireOrg(req, 'org:read');
    await prisma.notification.updateMany({ where: { organizationId: orgId, readAt: null }, data: { readAt: new Date() } });
    return { ok: true };
  });
}
