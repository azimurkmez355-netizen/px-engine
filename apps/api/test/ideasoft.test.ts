import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import type { FastifyInstance } from 'fastify';
import { getApp, registerUser, type Agent } from './helpers.js';
import { ideasoftProduct, startMockIdeasoft } from './mock-ideasoft.js';
import http from 'node:http';
import type { AddressInfo } from 'node:net';
import { prisma } from '../src/lib/prisma.js';
import { IdeasoftClient } from '../src/modules/ideasoft/client.js';

let app: FastifyInstance;
let mock: Awaited<ReturnType<typeof startMockIdeasoft>>;

beforeAll(async () => {
  app = await getApp();
  mock = await startMockIdeasoft();
});
afterAll(async () => {
  await mock.close();
});
beforeEach(() => {
  mock.state.products = [];
  mock.state.failProductsWith = undefined;
  mock.state.refreshError = undefined;
  mock.state.rateLimitOnce = false;
  mock.state.expireTokenOnce = false;
});

async function connectedStore(agent: Agent, environment: 'TEST' | 'LIVE' = 'TEST') {
  const s = await agent.req('POST', '/stores', { name: 'UstaPazar (test)', domain: mock.domain, environment });
  expect(s.status).toBe(201);
  expect(s.body.status).toBe('PENDING_CREDENTIALS');
  expect(s.body.accessMode).toBe('READ_ONLY');
  const c = await agent.req('PUT', `/stores/${s.body.id}/credentials`, { clientId: 'client-abc-123', clientSecret: 'secret-xyz' });
  expect(c.status).toBe(200);
  expect(c.body.status).toBe('AWAITING_AUTHORIZATION');
  const start = await agent.req('POST', `/stores/${s.body.id}/test`, { authorizeIfNeeded: true });
  expect(start.status).toBe(202);
  expect(start.body.ok).toBe(false);
  expect(start.raw).not.toContain('secret-xyz');
  const url = new URL(start.body.authorizeUrl);
  expect(url.pathname).toBe('/panel/auth');
  expect(url.searchParams.get('response_type')).toBe('code');
  expect(url.searchParams.get('redirect_uri')).toBe('http://localhost:4000/integrations/ideasoft/callback');
  const state = url.searchParams.get('state')!;
  const cb = await agent.req('GET', `/integrations/ideasoft/callback?code=auth-code-1&state=${encodeURIComponent(state)}`);
  expect(cb.status).toBe(302);
  expect(cb.headers.location).toContain('result=connected');
  return s.body.id as string;
}

describe('IdeaSoft connection', () => {
  it('reuses the existing grant after saving unchanged credentials and verifies the product list', async () => {
    const { agent } = await registerUser(app);
    const id = await connectedStore(agent);
    const saved = await agent.req('PUT', `/stores/${id}/credentials`, { clientId: 'client-abc-123', clientSecret: 'secret-xyz' });
    expect(saved.body).toMatchObject({ status: 'CONNECTED', credentials: { hasAccessToken: true, hasRefreshToken: true } });
    const before = mock.state.requests.length;
    mock.state.products = [ideasoftProduct(1)];
    const result = await agent.req('POST', `/stores/${id}/test`, { authorizeIfNeeded: true });
    expect(result.status).toBe(200);
    expect(result.body).toMatchObject({ ok: true, totalReported: 1 });
    expect(result.body).not.toHaveProperty('authorizeUrl');
    expect(mock.state.requests.slice(before)).toMatchObject([{ method: 'GET', path: expect.stringContaining('/admin-api/products?') }]);
  });

  it('clears old grants and pending callbacks when credentials change', async () => {
    const { agent } = await registerUser(app);
    const id = await connectedStore(agent);
    const old = await agent.req('POST', `/stores/${id}/oauth/start`);
    const state = new URL(old.body.authorizeUrl).searchParams.get('state');
    const saved = await agent.req('PUT', `/stores/${id}/credentials`, { clientId: 'client-abc-123', clientSecret: 'changed-secret' });
    expect(saved.body).toMatchObject({ status: 'AWAITING_AUTHORIZATION', credentials: { hasAccessToken: false, hasRefreshToken: false } });
    const cb = await agent.req('GET', `/integrations/ideasoft/callback?code=c&state=${state}`);
    expect(cb.headers.location).toContain('INVALID_STATE');
    const plain = await agent.req('POST', `/stores/${id}/test`);
    expect(plain.status).toBe(409);
    expect(plain.body.error.code).toBe('IDEASOFT_NOT_CONNECTED');
    expect((await agent.req('POST', `/stores/${id}/sync`)).status).toBe(409);
  });

  it('uses a saved refresh token without requesting approval again', async () => {
    const { agent } = await registerUser(app);
    const id = await connectedStore(agent);
    await prisma.storeCredential.update({ where: { storeId: id }, data: { encAccessToken: null } });
    const result = await agent.req('POST', `/stores/${id}/test`, { authorizeIfNeeded: true });
    expect(result.status).toBe(200);
    expect(result.body.ok).toBe(true);
    expect(mock.state.tokenCalls.at(-1)?.grant_type).toBe('refresh_token');
  });

  it('requests approval only for an invalid grant, never for a temporary refresh error', async () => {
    const { agent } = await registerUser(app);
    const id = await connectedStore(agent);
    await prisma.storeCredential.update({ where: { storeId: id }, data: { accessTokenExpiresAt: new Date(0) } });
    mock.state.refreshError = 'server_error';
    const outage = await agent.req('POST', `/stores/${id}/test`, { authorizeIfNeeded: true });
    expect(outage.status).toBe(502);
    expect(outage.body.error.code).toBe('IDEASOFT_UPSTREAM_ERROR');
    expect(outage.body).not.toHaveProperty('authorizeUrl');
    mock.state.refreshError = 'invalid_grant';
    const expired = await agent.req('POST', `/stores/${id}/test`, { authorizeIfNeeded: true });
    expect(expired.status).toBe(202);
    expect(expired.body.ok).toBe(false);
    expect(new URL(expired.body.authorizeUrl).pathname).toBe('/panel/auth');
    expect((await agent.req('POST', `/stores/${id}/sync`)).status).toBe(409);
  });

  it('never returns credentials or tokens to the client', async () => {
    const { agent } = await registerUser(app);
    const id = await connectedStore(agent);
    const view = await agent.req('GET', `/stores/${id}`);
    expect(view.body.status).toBe('CONNECTED');
    expect(view.raw).not.toContain('secret-xyz');
    expect(view.raw).not.toContain('client-abc-123');
    expect(view.raw).not.toMatch(/acc-\d/);
    expect(view.body.credentials.clientIdMasked).toBe('clie…23');
    const cred = await prisma.storeCredential.findUniqueOrThrow({ where: { storeId: id } });
    expect(cred.encClientSecret).not.toContain('secret-xyz');
    expect(cred.encAccessToken).not.toContain('acc-');
    // Token değişiminde doğru parametreler gönderildi
    expect(mock.state.tokenCalls.at(-1)).toMatchObject({ grant_type: 'authorization_code', code: 'auth-code-1' });
  });

  it('rejects reused or unknown OAuth state', async () => {
    const { agent } = await registerUser(app);
    const s = await agent.req('POST', '/stores', { name: 'Mağaza S', domain: mock.domain });
    await agent.req('PUT', `/stores/${s.body.id}/credentials`, { clientId: 'client-abc-123', clientSecret: 'secret-xyz' });
    const start = await agent.req('POST', `/stores/${s.body.id}/oauth/start`);
    const state = new URL(start.body.authorizeUrl).searchParams.get('state')!;
    const first = await agent.req('GET', `/integrations/ideasoft/callback?code=c&state=${state}`);
    expect(first.headers.location).toContain('result=connected');
    const replay = await agent.req('GET', `/integrations/ideasoft/callback?code=c&state=${state}`);
    expect(replay.headers.location).toContain('INVALID_STATE');
  });

  it('marks wrong client secret as a clear error, not success', async () => {
    const { agent } = await registerUser(app);
    const s = await agent.req('POST', '/stores', { name: 'Mağaza S', domain: mock.domain });
    await agent.req('PUT', `/stores/${s.body.id}/credentials`, { clientId: 'client-abc-123', clientSecret: 'wrong-secret' });
    const start = await agent.req('POST', `/stores/${s.body.id}/oauth/start`);
    const state = new URL(start.body.authorizeUrl).searchParams.get('state')!;
    const cb = await agent.req('GET', `/integrations/ideasoft/callback?code=c&state=${state}`);
    expect(cb.headers.location).toContain('TOKEN_EXCHANGE_FAILED');
    const view = await agent.req('GET', `/stores/${s.body.id}`);
    expect(view.body.status).toBe('ERROR');
    expect(view.raw).not.toContain('wrong-secret');
  });

  it('refuses sync before the store is connected', async () => {
    const { agent } = await registerUser(app);
    const s = await agent.req('POST', '/stores', { name: 'Mağaza S', domain: mock.domain });
    const r = await agent.req('POST', `/stores/${s.body.id}/sync`);
    expect(r.status).toBe(409);
    expect(r.body.error.code).toBe('STORE_NOT_CONNECTED');
  });
});

describe('custom domain redirect', () => {
  it('builds the approval link on the real IdeaSoft host when the custom domain redirects /panel/auth', async () => {
    // Özel alan adı: /panel/auth isteğini asıl IdeaSoft adresine yönlendirir (parametreler düşer).
    const custom = http.createServer((req, res) => {
      res.writeHead(301, { location: `http://${mock.domain}/panel/auth` });
      res.end();
    });
    await new Promise<void>((r) => custom.listen(0, '127.0.0.1', r));
    const customDomain = `127.0.0.1:${(custom.address() as AddressInfo).port}`;
    try {
      const { agent } = await registerUser(app);
      const s = await agent.req('POST', '/stores', { name: 'Özel alan adlı mağaza', domain: customDomain, environment: 'TEST' });
      await agent.req('PUT', `/stores/${s.body.id}/credentials`, { clientId: 'client-abc-123', clientSecret: 'secret-xyz' });
      const start = await agent.req('POST', `/stores/${s.body.id}/test`, { authorizeIfNeeded: true });
      expect(start.status).toBe(202);
      const url = new URL(start.body.authorizeUrl);
      expect(url.host).toBe(mock.domain);
      expect(url.pathname).toBe('/panel/auth');
      expect(url.searchParams.get('client_id')).toBe('client-abc-123');
      expect(url.searchParams.get('state')).toBeTruthy();
      // Onaydan sonra token ve ürün istekleri de asıl adrese gider.
      const cb = await agent.req('GET', `/integrations/ideasoft/callback?code=c&state=${encodeURIComponent(url.searchParams.get('state')!)}`);
      expect(cb.headers.location).toContain('result=connected');
      const store = await prisma.store.findUniqueOrThrow({ where: { id: s.body.id } });
      expect(store.apiHost).toBe(mock.domain);
      expect(store.domain).toBe(customDomain);
    } finally {
      await new Promise<void>((r) => custom.close(() => r()));
    }
  });
});

describe('custom domain via panel init script', () => {
  it('reads the real host from /admin-app/init (UstaPazar style) and keeps the approval parameters', async () => {
    // www.ustapazar.com gibi: /panel/auth 200 döner, ama panelin başlangıç betiği asıl adrese yalnızca yolu taşır.
    const custom = http.createServer((req, res) => {
      if (req.url === '/admin-app/init') {
        res.writeHead(200, { 'content-type': 'application/javascript' });
        return res.end(`if(location.hostname != '${mock.domain}'){ window.location.href = location.protocol + '//${mock.domain}' + location.pathname; }`);
      }
      res.writeHead(200, { 'content-type': 'text/html' });
      res.end('<html></html>');
    });
    await new Promise<void>((r) => custom.listen(0, '127.0.0.1', r));
    const customDomain = `127.0.0.1:${(custom.address() as AddressInfo).port}`;
    try {
      const { agent } = await registerUser(app);
      const s = await agent.req('POST', '/stores', { name: 'Betikle yönlenen mağaza', domain: customDomain, environment: 'TEST' });
      // Daha önce yanlış adres saklanmış olsa bile onayda yeniden bulunur.
      await prisma.store.update({ where: { id: s.body.id }, data: { apiHost: customDomain } });
      await agent.req('PUT', `/stores/${s.body.id}/credentials`, { clientId: 'client-abc-123', clientSecret: 'secret-xyz' });
      const start = await agent.req('POST', `/stores/${s.body.id}/test`, { authorizeIfNeeded: true });
      expect(start.status).toBe(202);
      const url = new URL(start.body.authorizeUrl);
      expect(url.host).toBe(mock.domain);
      expect(url.searchParams.get('client_id')).toBe('client-abc-123');
      const store = await prisma.store.findUniqueOrThrow({ where: { id: s.body.id } });
      expect(store.apiHost).toBe(mock.domain);
    } finally {
      await new Promise<void>((r) => custom.close(() => r()));
    }
  });
});

describe('catalog sync', () => {
  it('imports all pages, de-duplicates on re-sync, tracks changes and missing products', async () => {
    const { agent } = await registerUser(app);
    const id = await connectedStore(agent);
    mock.state.products = [
      ideasoftProduct(1, { name: 'Bosch Professional GSB 18V-55 Akülü Darbeli Matkap', brand: { id: 1, name: 'Bosch' }, barcode: '4006381333931' }),
      ideasoftProduct(2, { name: 'Makita DHP482RFE Akülü Darbeli Vidalama', brand: { id: 2, name: 'Makita' } }),
      ideasoftProduct(3, { name: 'DeWalt DCD796P2 Kömürsüz Darbeli Matkap' }),
      ideasoftProduct(4, { name: 'TCL 55C745 55" QLED TV', brand: { id: 4, name: 'TCL' }, categories: [{ id: 20, name: 'Televizyon' }] }),
      ideasoftProduct(5, { name: 'Matkap Ucu Seti 13mm' }),
      ideasoftProduct(6, { name: 'Varyant çocuk ürün', parent: { id: 1 } }),
      ideasoftProduct(7),
    ];

    const r1 = await agent.req('POST', `/stores/${id}/sync`);
    expect(r1.status).toBe(202);
    const run1 = await agent.req('GET', `/sync-runs/${r1.body.id}`);
    expect(run1.body).toMatchObject({ status: 'SUCCEEDED', created: 7, updated: 0, unchanged: 0, pagesFetched: 3, totalReported: 7 });

    // Yalnızca GET istekleri yapıldı (salt okunur)
    const apiCalls = mock.state.requests.filter((r) => r.path.startsWith('/admin-api'));
    expect(apiCalls.every((r) => r.method === 'GET')).toBe(true);

    const list = await agent.req('GET', `/products?storeId=${id}&pageSize=50`);
    expect(list.body.total).toBe(7);
    const facets = await agent.req('GET', `/products/facets?storeId=${id}`);
    const brands = facets.body.brands.map((b: { value: string }) => b.value);
    expect(brands).toEqual(expect.arrayContaining(['Bosch', 'Makita', 'DeWalt', 'TCL']));
    const bosch = list.body.items.find((p: { externalId: string }) => p.externalId === '1');
    expect(bosch.gtinValid).toBe(true);
    expect(bosch.pipelineStage).toBe('IDENTIFIED');
    const child = list.body.items.find((p: { externalId: string }) => p.externalId === '6');
    expect(child.parentExternalId).toBe('1');

    // Değişiklik + kaldırılan ürün
    mock.state.products[1] = { ...mock.state.products[1]!, price1: 999 };
    mock.state.products.pop();
    const r2 = await agent.req('POST', `/stores/${id}/sync`);
    const run2 = await agent.req('GET', `/sync-runs/${r2.body.id}`);
    expect(run2.body).toMatchObject({ status: 'SUCCEEDED', created: 0, updated: 1, unchanged: 5, markedMissing: 1 });
    expect(await prisma.storeProduct.count({ where: { storeId: id } })).toBe(7);

    const detail = await agent.req('GET', `/products/${list.body.items.find((p: { externalId: string }) => p.externalId === '2').id}`);
    expect(detail.body.changes[0].changedFields).toEqual(['price']);
    expect(detail.body.matchStatus).toBe('NOT_STARTED');
    // Hiç kaynak yapılandırılmadığı için modüllerin hiçbiri etkin değil
    expect(detail.body.eligibility.every((m: { status: string }) => m.status !== 'available')).toBe(true);

    const report = await agent.req('GET', `/reports/missing-data?storeId=${id}`);
    expect(report.body.rows.find((r: { key: string }) => r.key === 'missing_at_source').count).toBe(1);
  });

  it('discovery reports NO_SOURCE_AVAILABLE instead of inventing matches', async () => {
    const { agent } = await registerUser(app);
    const id = await connectedStore(agent);
    mock.state.products = [ideasoftProduct(1, { name: 'Bosch GSB 18V-55', brand: { id: 1, name: 'Bosch' } })];
    await agent.req('POST', `/stores/${id}/sync`);
    const list = await agent.req('GET', `/products?storeId=${id}`);
    const pid = list.body.items[0].id;
    const d = await agent.req('POST', '/products/discover', { ids: [pid] });
    expect(d.status).toBe(202);
    expect(d.body.sourcesActive).toBe(0);
    const detail = await agent.req('GET', `/products/${pid}`);
    expect(detail.body.matchStatus).toBe('NO_SOURCE_AVAILABLE');
    expect(detail.body.globalProductId).toBeNull();
  });

  it('retries after 429 and refreshes an expired token once', async () => {
    const { agent } = await registerUser(app);
    const id = await connectedStore(agent);
    mock.state.products = [ideasoftProduct(1), ideasoftProduct(2)];
    mock.state.rateLimitOnce = true;
    mock.state.expireTokenOnce = true;
    const r = await agent.req('POST', `/stores/${id}/sync`);
    const run = await agent.req('GET', `/sync-runs/${r.body.id}`);
    expect(run.body.status).toBe('SUCCEEDED');
    expect(run.body.created).toBe(2);
    expect(mock.state.tokenCalls.some((t) => t.grant_type === 'refresh_token')).toBe(true);
  });

  it('reports missing API permission clearly and without leaking upstream secrets', async () => {
    const { agent } = await registerUser(app);
    const id = await connectedStore(agent);
    mock.state.failProductsWith = 403;
    const r = await agent.req('POST', `/stores/${id}/sync`);
    const run = await agent.req('GET', `/sync-runs/${r.body.id}`);
    expect(run.body.status).toBe('FAILED');
    expect(run.body.errorCode).toBe('PERMISSION_DENIED');
    expect(run.raw).not.toContain('should-not-leak');
    const store = await agent.req('GET', `/stores/${id}`);
    expect(store.body.status).toBe('ERROR');
    expect(store.body.lastErrorMessage).toContain('okuma izni');
    const notes = await agent.req('GET', '/org/notifications');
    expect(notes.body.items[0].level).toBe('ERROR');
    // Bağlantı testi de aynı hatayı anlaşılır biçimde döndürür
    const test = await agent.req('POST', `/stores/${id}/test`, { authorizeIfNeeded: true });
    expect(test.status).toBe(502);
    expect(test.body.error.code).toBe('IDEASOFT_PERMISSION_DENIED');
  });

  it('rejects a second concurrent sync for the same store', async () => {
    const { agent, orgId } = await registerUser(app);
    const id = await connectedStore(agent);
    await prisma.syncRun.create({ data: { organizationId: orgId, storeId: id, status: 'RUNNING' } });
    expect((await agent.req('POST', `/stores/${id}/sync`)).status).toBe(409);
  });
});

describe('read-only guarantee', () => {
  it('client blocks every non-GET request while store is read-only', async () => {
    const { agent } = await registerUser(app);
    const id = await connectedStore(agent);
    const client = await IdeasoftClient.forStore(id);
    for (const m of ['POST', 'PUT', 'PATCH', 'DELETE'] as const) {
      await expect(client.request(m, '/products/1')).rejects.toMatchObject({ code: 'READ_ONLY_VIOLATION' });
    }
    expect(mock.state.requests.filter((r) => r.method !== 'GET' && r.path.startsWith('/admin-api'))).toHaveLength(0);
  });

  it('write access requires owner + typed domain and is refused on LIVE stores', async () => {
    const { agent } = await registerUser(app);
    const id = await connectedStore(agent, 'LIVE');
    expect((await agent.req('POST', `/stores/${id}/access-mode`, { mode: 'READ_WRITE', confirmDomain: 'yanlis.com' })).status).toBe(400);
    const r = await agent.req('POST', `/stores/${id}/access-mode`, { mode: 'READ_WRITE', confirmDomain: mock.domain });
    expect(r.status).toBe(409);
    expect(r.body.error.code).toBe('WRITE_NOT_AVAILABLE');
  });

  it('separates test and live stores for the same domain', async () => {
    const { agent } = await registerUser(app);
    const t = await agent.req('POST', '/stores', { name: 'Mağaza T', domain: mock.domain, environment: 'TEST' });
    const l = await agent.req('POST', '/stores', { name: 'Mağaza L', domain: mock.domain, environment: 'LIVE' });
    expect(t.status).toBe(201);
    expect(l.status).toBe(201);
    expect(t.body.id).not.toBe(l.body.id);
    expect((await agent.req('POST', '/stores', { name: 'Mağaza T2', domain: mock.domain, environment: 'TEST' })).status).toBe(409);
  });
});
