import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { hash, verify } from '@node-rs/argon2';
import { prisma } from '../../lib/prisma.js';
import { hashToken, randomToken } from '../../lib/crypto.js';
import { body } from '../../lib/http.js';
import { AppError, badRequest, conflict, forbidden } from '../../lib/errors.js';
import { clearSessionCookie, requireUser, SESSION_COOKIE, SESSION_TTL_MS, setSessionCookie } from '../../lib/auth.js';
import { audit } from '../../lib/audit.js';

const password = z.string().min(10, 'Şifre en az 10 karakter olmalı').max(200);
const email = z.string().trim().toLowerCase().email('Geçerli bir e-posta girin').max(200);

const registerSchema = z.object({
  name: z.string().trim().min(2).max(100),
  email,
  password,
  organizationName: z.string().trim().min(2).max(120),
});

const loginSchema = z.object({ email, password: z.string().min(1).max(200) });

export function slugify(s: string) {
  const map: Record<string, string> = { ç: 'c', ğ: 'g', ı: 'i', ö: 'o', ş: 's', ü: 'u' };
  return s
    .toLocaleLowerCase('tr')
    .replace(/[çğıöşü]/g, (c) => map[c] ?? c)
    .normalize('NFKD')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 48) || 'firma';
}

async function createSession(userId: string, organizationId: string | null, ip: string, ua?: string) {
  const token = randomToken();
  await prisma.session.create({
    data: {
      tokenHash: hashToken(token),
      userId,
      organizationId,
      expiresAt: new Date(Date.now() + SESSION_TTL_MS),
      ip,
      userAgent: ua?.slice(0, 300),
    },
  });
  return token;
}

export async function meResponse(userId: string, orgId: string | null) {
  const user = await prisma.user.findUniqueOrThrow({
    where: { id: userId },
    select: {
      id: true,
      email: true,
      name: true,
      memberships: { select: { role: true, organization: { select: { id: true, name: true, slug: true } } } },
    },
  });
  const active = user.memberships.find((m) => m.organization.id === orgId) ?? null;
  return {
    user: { id: user.id, email: user.email, name: user.name },
    organizations: user.memberships.map((m) => ({ ...m.organization, role: m.role })),
    activeOrganization: active ? { ...active.organization, role: active.role } : null,
  };
}

export default async function authRoutes(app: FastifyInstance) {
  const strict = { config: { rateLimit: { max: Number(process.env.PX_AUTH_RATE_LIMIT ?? 10), timeWindow: '1 minute' } } };

  app.post('/auth/register', strict, async (req, reply) => {
    const input = body(req, registerSchema);
    const exists = await prisma.user.findUnique({ where: { email: input.email } });
    if (exists) throw conflict('Bu e-posta ile kayıtlı bir hesap var');

    const passwordHash = await hash(input.password);
    const starter = await prisma.plan.findFirst({ where: { isActive: true }, orderBy: { sortOrder: 'asc' } });
    let slug = slugify(input.organizationName);
    if (await prisma.organization.findUnique({ where: { slug } })) slug = `${slug}-${randomToken(3).toLowerCase()}`;

    const { user, org } = await prisma.$transaction(async (tx) => {
      const user = await tx.user.create({ data: { email: input.email, name: input.name, passwordHash } });
      const org = await tx.organization.create({ data: { name: input.organizationName, slug } });
      await tx.membership.create({ data: { userId: user.id, organizationId: org.id, role: 'OWNER' } });
      if (starter) {
        await tx.subscription.create({ data: { organizationId: org.id, planId: starter.id, status: 'TRIALING' } });
      }
      return { user, org };
    });

    const token = await createSession(user.id, org.id, req.ip, req.headers['user-agent']);
    setSessionCookie(reply, token);
    await audit({ organizationId: org.id, userId: user.id, action: 'auth.register', ip: req.ip });
    return reply.code(201).send(await meResponse(user.id, org.id));
  });

  app.post('/auth/login', strict, async (req, reply) => {
    const input = body(req, loginSchema);
    const user = await prisma.user.findUnique({
      where: { email: input.email },
      include: { memberships: { orderBy: { createdAt: 'asc' } } },
    });
    // Kullanıcı yoksa da hash doğrulaması yaparak zamanlama farkını azalt.
    const ok = user
      ? await verify(user.passwordHash, input.password)
      : (await hash('timing-equalizer'), false);
    if (!user || !ok) throw new AppError(401, 'INVALID_CREDENTIALS', 'E-posta veya şifre hatalı');

    const orgId = user.memberships[0]?.organizationId ?? null;
    const token = await createSession(user.id, orgId, req.ip, req.headers['user-agent']);
    await prisma.user.update({ where: { id: user.id }, data: { lastLoginAt: new Date() } });
    setSessionCookie(reply, token);
    await audit({ organizationId: orgId, userId: user.id, action: 'auth.login', ip: req.ip });
    return meResponse(user.id, orgId);
  });

  app.post('/auth/logout', async (req, reply) => {
    const token = req.cookies[SESSION_COOKIE];
    if (token) await prisma.session.deleteMany({ where: { tokenHash: hashToken(token) } });
    clearSessionCookie(reply);
    return { ok: true };
  });

  app.get('/auth/me', async (req) => {
    const a = requireUser(req);
    return meResponse(a.userId, a.orgId);
  });

  app.post('/auth/switch-organization', async (req) => {
    const a = requireUser(req);
    const { organizationId } = body(req, z.object({ organizationId: z.string().min(1) }));
    const m = await prisma.membership.findUnique({
      where: { userId_organizationId: { userId: a.userId, organizationId } },
    });
    if (!m) throw forbidden('Bu firmaya erişiminiz yok');
    await prisma.session.update({ where: { id: a.sessionId }, data: { organizationId } });
    return meResponse(a.userId, organizationId);
  });

  app.post('/auth/change-password', strict, async (req) => {
    const a = requireUser(req);
    const input = body(req, z.object({ currentPassword: z.string().min(1), newPassword: password }));
    const user = await prisma.user.findUniqueOrThrow({ where: { id: a.userId } });
    if (!(await verify(user.passwordHash, input.currentPassword))) throw badRequest('Mevcut şifre hatalı');
    await prisma.user.update({ where: { id: a.userId }, data: { passwordHash: await hash(input.newPassword) } });
    // Diğer tüm oturumları kapat
    await prisma.session.deleteMany({ where: { userId: a.userId, id: { not: a.sessionId } } });
    await audit({ organizationId: a.orgId, userId: a.userId, action: 'auth.password_changed', ip: req.ip });
    return { ok: true };
  });

  app.get('/auth/sessions', async (req) => {
    const a = requireUser(req);
    const sessions = await prisma.session.findMany({
      where: { userId: a.userId, expiresAt: { gt: new Date() } },
      select: { id: true, ip: true, userAgent: true, createdAt: true, expiresAt: true },
      orderBy: { createdAt: 'desc' },
    });
    return sessions.map((s) => ({ ...s, current: s.id === a.sessionId }));
  });

  // Davet kabulü (kayıtlı veya yeni kullanıcı)
  app.post('/auth/accept-invitation', strict, async (req, reply) => {
    const input = body(
      req,
      z.object({ token: z.string().min(10), name: z.string().trim().min(2).max(100).optional(), password: password.optional() }),
    );
    const inv = await prisma.invitation.findUnique({ where: { tokenHash: hashToken(input.token) } });
    if (!inv || inv.acceptedAt || inv.revokedAt || inv.expiresAt < new Date()) {
      throw badRequest('Davet geçersiz veya süresi dolmuş');
    }
    let user = await prisma.user.findUnique({ where: { email: inv.email } });
    if (user) {
      // Mevcut kullanıcı: oturum açık ve aynı e-posta olmalı
      if (!req.auth || req.auth.userId !== user.id) {
        throw new AppError(401, 'LOGIN_REQUIRED', 'Daveti kabul etmek için bu e-posta ile giriş yapın');
      }
    } else {
      if (!input.name || !input.password) throw badRequest('Ad ve şifre gerekli');
      user = await prisma.user.create({
        data: { email: inv.email, name: input.name, passwordHash: await hash(input.password) },
      });
    }
    await prisma.$transaction([
      prisma.membership.upsert({
        where: { userId_organizationId: { userId: user.id, organizationId: inv.organizationId } },
        create: { userId: user.id, organizationId: inv.organizationId, role: inv.role },
        update: {},
      }),
      prisma.invitation.update({ where: { id: inv.id }, data: { acceptedAt: new Date() } }),
    ]);
    const token = await createSession(user.id, inv.organizationId, req.ip, req.headers['user-agent']);
    setSessionCookie(reply, token);
    await audit({ organizationId: inv.organizationId, userId: user.id, action: 'members.invitation_accepted' });
    return meResponse(user.id, inv.organizationId);
  });
}
