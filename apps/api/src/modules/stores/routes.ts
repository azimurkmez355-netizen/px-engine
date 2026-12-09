import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { prisma } from '../../lib/prisma.js';
import { requireOrg, requireUser } from '../../lib/auth.js';
import { body, idParam, params, query } from '../../lib/http.js';
import { AppError, badRequest, conflict, notFound } from '../../lib/errors.js';
import { encryptSecret, decryptSecret, hashToken, maskSecret, randomToken, safeEqual } from '../../lib/crypto.js';
import { audit } from '../../lib/audit.js';
import { env, encryptionConfigured } from '../../config/env.js';
import { apiHostFor, normalizeStoreDomain } from '../ideasoft/host.js';
import { buildAuthorizeUrl, exchangeCode, redirectUri } from '../ideasoft/oauth.js';
import { IdeasoftClient } from '../ideasoft/client.js';
import { IdeasoftError, IDEASOFT_ERROR_HELP } from '../ideasoft/errors.js';
import { ideasoftConfig, IDEASOFT_CALLBACK_PATH } from '../ideasoft/config.js';
import { enqueue } from '../../jobs/queue.js';
import { scrubSecrets } from '../../lib/logger.js';

const storeSelect = {
  id: true, name: true, platform: true, domain: true, environment: true, status: true, accessMode: true,
  writeApprovedAt: true, grantedScopes: true, lastSyncAt: true, lastErrorCode: true, lastErrorMessage: true,
  lastErrorAt: true, createdAt: true,
} as const;

async function storeView(storeId: string) {
  const s = await prisma.store.findUniqueOrThrow({
    where: { id: storeId },
    select: { ...storeSelect, credential: true, _count: { select: { products: true } } },
  });
  const c = s.credential;
  const lastRun = await prisma.syncRun.findFirst({ where: { storeId }, orderBy: { queuedAt: 'desc' } });
  const { credential: _c, _count, ...rest } = s;
  return {
    ...rest,
    productCount: _count.products,
    credentials: {
      hasClientCredentials: !!c,
      clientIdMasked: c ? maskSecret(decryptSecret(c.encClientId)) : null,
      hasAccessToken: !!c?.encAccessToken,
      hasRefreshToken: !!c?.encRefreshToken,
      accessTokenExpiresAt: c?.accessTokenExpiresAt ?? null,
    },
    lastRun,
  };
}

async function ownedStore(orgId: string, id: string) {
  const s = await prisma.store.findFirst({ where: { id, organizationId: orgId } });
  if (!s) throw notFound('Mağaza');
  return s;
}

async function startAuthorization(store: { id: string; organizationId: string; domain: string; apiHost?: string | null }, userId: string) {
  const cred = await prisma.storeCredential.findUnique({ where: { storeId: store.id }, select: { encClientId: true } });
  if (!cred) throw badRequest('Önce IdeaSoft API Client ID ve Client Secret bilgilerini girin');
  const state = randomToken();
  await prisma.oAuthState.create({
    data: { stateHash: hashToken(state), storeId: store.id, userId, expiresAt: new Date(Date.now() + 10 * 60_000) },
  });
  await audit({ organizationId: store.organizationId, userId, action: 'store.oauth_started', targetType: 'store', targetId: store.id });
  // Özel alan adı asıl IdeaSoft adresine yönleniyorsa parametreler düşer; izin adresi asıl alan adıyla kurulur.
  // Her onayda yeniden bulunur: önceden yanlış saklanmış adres (ör. www.ustapazar.com) kendiliğinden düzelir.
  const host = await apiHostFor(store, true);
  return { authorizeUrl: buildAuthorizeUrl(host, decryptSecret(cred.encClientId), state) };
}

async function verifyConnection(storeId: string) {
  const client = await IdeasoftClient.forStore(storeId);
  const page = await client.listProducts(1, 1);
  await prisma.store.update({
    where: { id: storeId },
    data: { status: 'CONNECTED', lastErrorCode: null, lastErrorMessage: null, lastErrorAt: null },
  });
  return page;
}

function ideasoftToApp(e: unknown): AppError {
  if (e instanceof IdeasoftError) {
    const status = e.code === 'READ_ONLY_VIOLATION' ? 403 : e.code === 'NOT_CONNECTED' ? 409 : 502;
    return new AppError(status, `IDEASOFT_${e.code}`, scrubSecrets(e.message));
  }
  return new AppError(502, 'IDEASOFT_ERROR', 'IdeaSoft bağlantısında beklenmeyen hata');
}

export default async function storeRoutes(app: FastifyInstance) {
  app.get('/integrations/ideasoft/info', async (req) => {
    requireOrg(req, 'stores:read');
    return {
      redirectUri: redirectUri(),
      encryptionConfigured,
      requestedAccess: ideasoftConfig.requestedScopes,
      accessModeDefault: 'READ_ONLY',
      endpoints: {
        authorize: ideasoftConfig.authorizePath,
        token: ideasoftConfig.tokenPath,
        products: `${ideasoftConfig.apiBasePath}${ideasoftConfig.productsPath}`,
        pageSize: ideasoftConfig.pageSize,
        minRequestIntervalMs: ideasoftConfig.minRequestIntervalMs,
      },
      endpointVerification: 'Bağlantı testi, ürün listesini salt okunur bir istekle kontrol eder.',
      errorHelp: IDEASOFT_ERROR_HELP,
    };
  });

  app.get('/stores', async (req) => {
    const { orgId } = requireOrg(req, 'stores:read');
    const stores = await prisma.store.findMany({ where: { organizationId: orgId }, select: { id: true }, orderBy: { createdAt: 'asc' } });
    return Promise.all(stores.map((s) => storeView(s.id)));
  });

  app.post('/stores', async (req, reply) => {
    const { orgId, userId } = requireOrg(req, 'stores:manage');
    const input = body(
      req,
      z.object({
        name: z.string().trim().min(2).max(100),
        domain: z.string().trim().min(3).max(255),
        environment: z.enum(['TEST', 'LIVE']).default('TEST'),
        platform: z.literal('IDEASOFT').default('IDEASOFT'),
      }),
    );
    let domain: string;
    try {
      domain = normalizeStoreDomain(input.domain);
    } catch (e) {
      throw badRequest((e as Error).message);
    }
    const dup = await prisma.store.findFirst({
      where: { organizationId: orgId, platform: input.platform, domain, environment: input.environment },
    });
    if (dup) throw conflict('Bu mağaza bu ortam için zaten ekli');
    const s = await prisma.store.create({
      data: { organizationId: orgId, name: input.name, domain, environment: input.environment, platform: input.platform },
    });
    await audit({ organizationId: orgId, userId, action: 'store.created', targetType: 'store', targetId: s.id, meta: { domain, environment: input.environment } });
    return reply.code(201).send(await storeView(s.id));
  });

  app.get('/stores/:id', async (req) => {
    const { orgId } = requireOrg(req, 'stores:read');
    const { id } = params(req, idParam);
    await ownedStore(orgId, id);
    return storeView(id);
  });

  app.patch('/stores/:id', async (req) => {
    const { orgId, userId } = requireOrg(req, 'stores:manage');
    const { id } = params(req, idParam);
    await ownedStore(orgId, id);
    const input = body(req, z.object({ name: z.string().trim().min(2).max(100) }));
    await prisma.store.update({ where: { id }, data: { name: input.name } });
    await audit({ organizationId: orgId, userId, action: 'store.renamed', targetType: 'store', targetId: id });
    return storeView(id);
  });

  /** API kimlik bilgileri: şifrelenerek saklanır, asla geri döndürülmez. */
  app.put('/stores/:id/credentials', async (req) => {
    const { orgId, userId } = requireOrg(req, 'stores:manage');
    const { id } = params(req, idParam);
    await ownedStore(orgId, id);
    const input = body(
      req,
      z.object({ clientId: z.string().trim().min(4).max(500), clientSecret: z.string().trim().min(4).max(1000) }),
    );
    // Aynı uygulama bilgilerini tekrar kaydetmek mevcut erişimi sıfırlamamalı.
    const current = await prisma.storeCredential.findUnique({ where: { storeId: id } });
    if (current && safeEqual(decryptSecret(current.encClientId), input.clientId)
      && safeEqual(decryptSecret(current.encClientSecret), input.clientSecret)) {
      return storeView(id);
    }
    const data = {
      encClientId: encryptSecret(input.clientId),
      encClientSecret: encryptSecret(input.clientSecret),
      encAccessToken: null,
      encRefreshToken: null,
      accessTokenExpiresAt: null,
      refreshTokenExpiresAt: null,
    };
    await prisma.$transaction([
      prisma.storeCredential.upsert({ where: { storeId: id }, create: { storeId: id, ...data }, update: data }),
      prisma.oAuthState.deleteMany({ where: { storeId: id, usedAt: null } }),
      prisma.store.update({
        where: { id },
        data: { status: 'AWAITING_AUTHORIZATION', lastErrorCode: null, lastErrorMessage: null, lastErrorAt: null, grantedScopes: null },
      }),
    ]);
    await audit({ organizationId: orgId, userId, action: 'store.credentials_updated', targetType: 'store', targetId: id });
    return storeView(id);
  });

  app.post('/stores/:id/oauth/start', async (req) => {
    const { orgId, userId } = requireOrg(req, 'stores:manage');
    const { id } = params(req, idParam);
    const store = await ownedStore(orgId, id);
    return startAuthorization(store, userId);
  });

  // IdeaSoft OAuth dönüşü — tarayıcı yönlendirmesi
  app.get(IDEASOFT_CALLBACK_PATH, async (req, reply) => {
    const q = query(
      req,
      z.object({ code: z.string().max(2000).optional(), state: z.string().max(200).optional(), error: z.string().max(200).optional() }),
    );
    const back = (storeId: string | null, result: string, code?: string) => {
      const u = new URL('/integrations/ideasoft', env.APP_URL);
      if (storeId) u.searchParams.set('store', storeId);
      u.searchParams.set('result', result);
      if (code) u.searchParams.set('code', code);
      return reply.redirect(u.toString());
    };
    if (!q.state) return back(null, 'error', 'MISSING_STATE');
    const st = await prisma.oAuthState.findUnique({ where: { stateHash: hashToken(q.state) }, include: { store: true } });
    if (!st || st.usedAt || st.expiresAt < new Date()) return back(null, 'error', 'INVALID_STATE');
    await prisma.oAuthState.update({ where: { id: st.id }, data: { usedAt: new Date() } });

    const user = requireUser(req);
    if (user.userId !== st.userId) return back(st.storeId, 'error', 'SESSION_MISMATCH');
    if (q.error || !q.code) {
      await prisma.store.update({
        where: { id: st.storeId },
        data: { status: 'ERROR', lastErrorCode: 'AUTHORIZATION_DENIED', lastErrorMessage: 'Mağaza yetkilendirmesi reddedildi veya iptal edildi.', lastErrorAt: new Date() },
      });
      return back(st.storeId, 'error', 'AUTHORIZATION_DENIED');
    }
    try {
      await exchangeCode(st.storeId, q.code);
      await verifyConnection(st.storeId);
      await audit({ organizationId: st.store.organizationId, userId: user.userId, action: 'store.connected', targetType: 'store', targetId: st.storeId });
      return back(st.storeId, 'connected');
    } catch (e) {
      const err = e instanceof IdeasoftError ? e : new IdeasoftError('TOKEN_EXCHANGE_FAILED');
      await prisma.store.update({
        where: { id: st.storeId },
        data: { status: 'ERROR', lastErrorCode: err.code, lastErrorMessage: scrubSecrets(err.message), lastErrorAt: new Date() },
      });
      return back(st.storeId, 'error', err.code);
    }
  });

  app.post('/stores/:id/test', async (req, reply) => {
    const { orgId, userId } = requireOrg(req, 'stores:manage');
    const { id } = params(req, idParam);
    const store = await ownedStore(orgId, id);
    const input = body(req, z.object({ authorizeIfNeeded: z.boolean().optional() }).optional());
    const started = Date.now();
    try {
      const page = await verifyConnection(id);
      await audit({ organizationId: orgId, userId, action: 'store.connection_tested', targetType: 'store', targetId: id, meta: { ok: true } });
      return { ok: true, latencyMs: Date.now() - started, totalReported: page.total ?? (await IdeasoftClient.forStore(id).then((c) => c.countProducts()).catch(() => null)), sampleFields: page.items[0] ? Object.keys(page.items[0]).sort() : [] };
    } catch (e) {
      const appErr = ideasoftToApp(e);
      if (e instanceof IdeasoftError && e.code !== 'NOT_CONNECTED') {
        await prisma.store.update({
          where: { id },
          data: {
            ...(['AUTH_INVALID', 'AUTH_EXPIRED', 'PERMISSION_DENIED'].includes(e.code) ? { status: 'ERROR' as const } : {}),
            lastErrorCode: e.code,
            lastErrorMessage: appErr.message,
            lastErrorAt: new Date(),
          },
        });
      }
      // Sadece etkileşimli testte, anahtar yoksa veya yenilenemiyorsa onay iste.
      if (input?.authorizeIfNeeded && e instanceof IdeasoftError && ['NOT_CONNECTED', 'AUTH_EXPIRED', 'AUTH_INVALID'].includes(e.code)) {
        const { authorizeUrl } = await startAuthorization(store, userId);
        return reply.code(202).send({ ok: false, authorizeUrl });
      }
      await audit({ organizationId: orgId, userId, action: 'store.connection_tested', targetType: 'store', targetId: id, meta: { ok: false, code: appErr.code } });
      throw appErr;
    }
  });

  app.post('/stores/:id/sync', async (req, reply) => {
    const { orgId, userId } = requireOrg(req, 'sync:run');
    const { id } = params(req, idParam);
    const store = await ownedStore(orgId, id);
    if (store.status !== 'CONNECTED') {
      throw new AppError(409, 'STORE_NOT_CONNECTED', 'Senkronizasyon için mağazanın bağlı ve yetkilendirilmiş olması gerekir');
    }
    const active = await prisma.syncRun.findFirst({ where: { storeId: id, status: { in: ['QUEUED', 'RUNNING'] } } });
    if (active) throw conflict('Bu mağaza için devam eden bir senkronizasyon var');
    const run = await prisma.syncRun.create({ data: { organizationId: orgId, storeId: id, kind: 'FULL', triggeredById: userId } });
    await audit({ organizationId: orgId, userId, action: 'store.sync_requested', targetType: 'store', targetId: id });
    await enqueue({ type: 'store-sync', syncRunId: run.id }, { jobId: run.id });
    return reply.code(202).send(await prisma.syncRun.findUniqueOrThrow({ where: { id: run.id } }));
  });

  app.get('/stores/:id/sync-runs', async (req) => {
    const { orgId } = requireOrg(req, 'stores:read');
    const { id } = params(req, idParam);
    await ownedStore(orgId, id);
    return prisma.syncRun.findMany({ where: { storeId: id }, orderBy: { queuedAt: 'desc' }, take: 30 });
  });

  app.get('/sync-runs', async (req) => {
    const { orgId } = requireOrg(req, 'stores:read');
    return prisma.syncRun.findMany({
      where: { organizationId: orgId },
      orderBy: { queuedAt: 'desc' },
      take: 50,
      include: { store: { select: { name: true, environment: true } } },
    });
  });

  app.get('/sync-runs/:id', async (req) => {
    const { orgId } = requireOrg(req, 'stores:read');
    const { id } = params(req, idParam);
    const run = await prisma.syncRun.findFirst({
      where: { id, organizationId: orgId },
      include: { errors: { take: 200, orderBy: { createdAt: 'asc' } }, store: { select: { name: true } } },
    });
    if (!run) throw notFound('Senkronizasyon');
    return run;
  });

  app.post('/sync-runs/:id/cancel', async (req) => {
    const { orgId, userId } = requireOrg(req, 'sync:run');
    const { id } = params(req, idParam);
    const r = await prisma.syncRun.updateMany({
      where: { id, organizationId: orgId, status: { in: ['QUEUED', 'RUNNING'] } },
      data: { status: 'CANCELED', finishedAt: new Date() },
    });
    if (!r.count) throw badRequest('Bu senkronizasyon iptal edilemez');
    await audit({ organizationId: orgId, userId, action: 'store.sync_canceled', targetId: id });
    return { ok: true };
  });

  app.post('/stores/:id/disconnect', async (req) => {
    const { orgId, userId } = requireOrg(req, 'stores:manage');
    const { id } = params(req, idParam);
    await ownedStore(orgId, id);
    await prisma.storeCredential.updateMany({
      where: { storeId: id },
      data: { encAccessToken: null, encRefreshToken: null, accessTokenExpiresAt: null },
    });
    await prisma.store.update({ where: { id }, data: { status: 'DISCONNECTED', accessMode: 'READ_ONLY', writeApprovedAt: null, writeApprovedById: null } });
    await audit({ organizationId: orgId, userId, action: 'store.disconnected', targetType: 'store', targetId: id });
    return storeView(id);
  });

  app.delete('/stores/:id', async (req) => {
    const { orgId, userId } = requireOrg(req, 'stores:manage');
    const { id } = params(req, idParam);
    const input = body(req, z.object({ confirmDomain: z.string() }));
    const s = await ownedStore(orgId, id);
    if (input.confirmDomain.trim().toLowerCase() !== s.domain) throw badRequest('Onay için mağaza alan adını doğru yazın');
    await prisma.store.delete({ where: { id } });
    await audit({ organizationId: orgId, userId, action: 'store.deleted', targetType: 'store', targetId: id, meta: { domain: s.domain } });
    return { ok: true };
  });

  /**
   * Yazma erişimi onayı. Yalnızca firma sahibi açabilir, alan adı yazılarak onaylanır.
   * Not: Bu sürümde mağazaya yazan hiçbir işlem bulunmuyor; onay kaydı ileride
   * eklenecek yazma işlemlerinin ön koşuludur.
   */
  app.post('/stores/:id/access-mode', async (req) => {
    const { orgId, userId } = requireOrg(req, 'stores:approve-write');
    const { id } = params(req, idParam);
    const s = await ownedStore(orgId, id);
    const input = body(req, z.object({ mode: z.enum(['READ_ONLY', 'READ_WRITE']), confirmDomain: z.string().optional() }));
    if (input.mode === 'READ_WRITE') {
      if (input.confirmDomain?.trim().toLowerCase() !== s.domain) throw badRequest('Onay için mağaza alan adını doğru yazın');
      if (s.environment === 'LIVE') {
        throw new AppError(409, 'WRITE_NOT_AVAILABLE', 'Canlı mağazada yazma erişimi bu sürümde açılamaz. Önce test ortamında doğrulanmalıdır.');
      }
    }
    await prisma.store.update({
      where: { id },
      data:
        input.mode === 'READ_WRITE'
          ? { accessMode: 'READ_WRITE', writeApprovedAt: new Date(), writeApprovedById: userId }
          : { accessMode: 'READ_ONLY', writeApprovedAt: null, writeApprovedById: null },
    });
    await audit({ organizationId: orgId, userId, action: 'store.access_mode_changed', targetType: 'store', targetId: id, meta: { mode: input.mode } });
    return storeView(id);
  });
}
