import type { FastifyReply, FastifyRequest } from 'fastify';
import type { Role } from '@prisma/client';
import { prisma } from './prisma.js';
import { hashToken } from './crypto.js';
import { AppError, forbidden, unauthorized } from './errors.js';
import { can, type Permission } from './rbac.js';
import { isProd } from '../config/env.js';

export const SESSION_COOKIE = 'px_session';
export const SESSION_TTL_MS = 1000 * 60 * 60 * 24 * 14;

export interface AuthContext {
  userId: string;
  sessionId: string;
  orgId: string | null;
  role: Role | null;
}

declare module 'fastify' {
  interface FastifyRequest {
    auth: AuthContext | null;
  }
}

export function setSessionCookie(reply: FastifyReply, token: string) {
  reply.setCookie(SESSION_COOKIE, token, {
    httpOnly: true,
    secure: isProd,
    sameSite: 'lax',
    path: '/',
    maxAge: SESSION_TTL_MS / 1000,
  });
}

export function clearSessionCookie(reply: FastifyReply) {
  reply.clearCookie(SESSION_COOKIE, { path: '/' });
}

/** Her istekte çağrılır; oturumu çözer ama zorunlu kılmaz. */
export async function resolveSession(req: FastifyRequest) {
  req.auth = null;
  const token = req.cookies[SESSION_COOKIE];
  if (!token) return;
  const session = await prisma.session.findUnique({ where: { tokenHash: hashToken(token) } });
  if (!session || session.expiresAt < new Date()) return;
  let role: Role | null = null;
  let orgId = session.organizationId;
  if (orgId) {
    const m = await prisma.membership.findUnique({
      where: { userId_organizationId: { userId: session.userId, organizationId: orgId } },
    });
    if (m) role = m.role;
    else orgId = null; // üyelik kaldırıldıysa organizasyon erişimi düşer
  }
  req.auth = { userId: session.userId, sessionId: session.id, orgId, role };
}

export function requireUser(req: FastifyRequest): AuthContext {
  if (!req.auth) throw unauthorized();
  return req.auth;
}

/** Kiracı kapsamlı erişim: oturum + aktif organizasyon + izin. */
export function requireOrg(req: FastifyRequest, perm: Permission): { userId: string; orgId: string; role: Role } {
  const a = requireUser(req);
  if (!a.orgId || !a.role) throw new AppError(403, 'NO_ORGANIZATION', 'Aktif bir firma seçilmedi');
  if (!can(a.role, perm)) throw forbidden();
  return { userId: a.userId, orgId: a.orgId, role: a.role };
}
