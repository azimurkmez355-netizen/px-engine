import Fastify, { type FastifyError } from 'fastify';
import cookie from '@fastify/cookie';
import cors from '@fastify/cors';
import helmet from '@fastify/helmet';
import rateLimit from '@fastify/rate-limit';
import { env } from './config/env.js';
import { loggerOptions } from './lib/logger.js';
import { AppError } from './lib/errors.js';
import { resolveSession } from './lib/auth.js';
import authRoutes from './modules/auth/routes.js';
import orgRoutes from './modules/org/routes.js';
import storeRoutes from './modules/stores/routes.js';
import catalogRoutes from './modules/catalog/routes.js';
import sourceRoutes from './modules/sources/routes.js';
import experienceRoutes from './modules/experiences/routes.js';
import dashboardRoutes from './modules/dashboard/routes.js';
import planRoutes from './modules/plans/routes.js';
import { IDEASOFT_CALLBACK_PATH } from './modules/ideasoft/config.js';

const STATE_CHANGING = new Set(['POST', 'PUT', 'PATCH', 'DELETE']);

export async function buildApp() {
  const app = Fastify({
    logger: loggerOptions,
    trustProxy: true,
    bodyLimit: 1024 * 1024,
    genReqId: () => crypto.randomUUID(),
  });

  await app.register(helmet, { contentSecurityPolicy: false });
  await app.register(cors, {
    origin: (origin, cb) => cb(null, !origin || origin === env.APP_URL || origin.startsWith(`${env.APP_URL}`)),
    credentials: true,
  });
  await app.register(cookie);
  await app.register(rateLimit, { max: Number(process.env.PX_RATE_LIMIT ?? 300), timeWindow: '1 minute' });

  app.decorateRequest('auth', null);
  app.addHook('onRequest', async (req) => {
    // CSRF: durum değiştiren istekler özel başlık taşımalı (tarayıcı formları bunu gönderemez).
    if (STATE_CHANGING.has(req.method) && !req.url.startsWith('/public/')) {
      if (req.headers['x-px-client'] !== 'web') {
        throw new AppError(403, 'CSRF', 'İstek doğrulanamadı');
      }
    }
    if (req.url.startsWith('/public/')) return;
    await resolveSession(req);
  });

  app.setErrorHandler((err: FastifyError | AppError, req, reply) => {
    if (err instanceof AppError) {
      return reply.code(err.statusCode).send({ error: { code: err.code, message: err.message, details: err.details } });
    }
    if ((err as FastifyError).statusCode === 429) {
      return reply.code(429).send({ error: { code: 'RATE_LIMITED', message: 'Çok fazla istek. Lütfen biraz bekleyin.' } });
    }
    if ((err as FastifyError).validation || (err as FastifyError).statusCode === 400) {
      return reply.code(400).send({ error: { code: 'BAD_REQUEST', message: 'Geçersiz istek' } });
    }
    req.log.error({ err }, 'unhandled error');
    return reply.code(500).send({ error: { code: 'INTERNAL', message: 'Beklenmeyen bir hata oluştu' } });
  });

  await app.register(authRoutes);
  await app.register(orgRoutes);
  await app.register(storeRoutes);
  await app.register(catalogRoutes);
  await app.register(sourceRoutes);
  await app.register(experienceRoutes);
  await app.register(dashboardRoutes);
  await app.register(planRoutes);

  void IDEASOFT_CALLBACK_PATH;
  return app;
}
