import Fastify, { type FastifyError } from 'fastify';
import fastifyStatic from '@fastify/static';
import { existsSync } from 'node:fs';
import path from 'node:path';
import cookie from '@fastify/cookie';
import cors from '@fastify/cors';
import helmet from '@fastify/helmet';
import rateLimit from '@fastify/rate-limit';
import { env } from './config/env.js';
import { loggerOptions } from './lib/logger.js';
import { AppError } from './lib/errors.js';
import { resolveSession } from './lib/auth.js';
import { loadSecrets } from './config/secrets.js';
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

/**
 * Üretimde tek servis: panel "/" altında, API "/api" altında sunulur.
 * WEB_DIST tanımlıysa /api önekli istekler API'ye, diğerleri panel dosyalarına yönlendirilir.
 */
const WEB_DIST = process.env.WEB_DIST ? path.resolve(process.env.WEB_DIST) : null;
const WEB_PREFIX = '/__web';

export async function buildApp() {
  await loadSecrets();
  const serveWeb = !!WEB_DIST && existsSync(path.join(WEB_DIST, 'index.html'));
  const app = Fastify({
    rewriteUrl: serveWeb
      ? (req) => {
          const url = req.url ?? '/';
          if (url === '/api' || url.startsWith('/api/') || url.startsWith('/api?')) return url.slice(4) || '/';
          return WEB_PREFIX + url;
        }
      : undefined,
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
    if (req.url.startsWith('/public/') || req.url.startsWith(WEB_PREFIX)) return;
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

  if (serveWeb) {
    await app.register(fastifyStatic, { root: WEB_DIST!, prefix: `${WEB_PREFIX}/`, wildcard: false, index: false, maxAge: '1h' });
    // SPA: bilinmeyen panel yolları index.html'e düşer (önbelleğe alınmaz).
    app.get(`${WEB_PREFIX}/*`, async (_req, reply) => reply.header('cache-control', 'no-cache').sendFile('index.html'));
    app.get(WEB_PREFIX, async (_req, reply) => reply.header('cache-control', 'no-cache').sendFile('index.html'));
  }

  void IDEASOFT_CALLBACK_PATH;
  return app;
}
