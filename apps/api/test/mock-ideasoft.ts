import http from 'node:http';
import type { AddressInfo } from 'node:net';

/**
 * YALNIZCA TEST: IdeaSoft OAuth + Admin API davranışını taklit eden yerel sunucu.
 * Uygulama kodu bunu kullanmaz; panelde hiçbir zaman sahte veri gösterilmez.
 */
export interface MockState {
  products: Array<Record<string, unknown>>;
  requests: Array<{ method: string; path: string; auth?: string }>;
  tokenCalls: Array<Record<string, string>>;
  failProductsWith?: number;
  refreshError?: 'invalid_grant' | 'server_error';
  rateLimitOnce?: boolean;
  expireTokenOnce?: boolean;
  validTokens: Set<string>;
}

export async function startMockIdeasoft() {
  const state: MockState = { products: [], requests: [], tokenCalls: [], validTokens: new Set() };
  let tokenSeq = 0;
  const server = http.createServer((req, res) => {
    const url = new URL(req.url!, 'http://x');
    state.requests.push({ method: req.method!, path: url.pathname + url.search, auth: req.headers.authorization });
    let body = '';
    req.on('data', (c) => (body += c));
    req.on('end', () => {
      if (url.pathname === '/oauth/v2/token' && req.method === 'POST') {
        const form = Object.fromEntries(new URLSearchParams(body));
        state.tokenCalls.push(form);
        if (form.grant_type === 'refresh_token' && state.refreshError) {
          res.writeHead(state.refreshError === 'invalid_grant' ? 400 : 503, { 'content-type': 'application/json' });
          return res.end(JSON.stringify({ error: state.refreshError }));
        }
        if (form.client_secret !== 'secret-xyz') {
          res.writeHead(400, { 'content-type': 'application/json' });
          return res.end(JSON.stringify({ error: 'invalid_client' }));
        }
        const access = `acc-${++tokenSeq}`;
        state.validTokens.add(access);
        res.writeHead(200, { 'content-type': 'application/json' });
        return res.end(
          JSON.stringify({ access_token: access, refresh_token: `ref-${tokenSeq}`, expires_in: 86400, token_type: 'bearer', scope: 'product_read' }),
        );
      }
      if (url.pathname === '/admin-api/products' && req.method === 'GET') {
        const token = (req.headers.authorization ?? '').replace('Bearer ', '');
        if (state.expireTokenOnce) {
          state.expireTokenOnce = false;
          state.validTokens.delete(token);
        }
        if (!state.validTokens.has(token)) {
          res.writeHead(401);
          return res.end();
        }
        if (state.rateLimitOnce) {
          state.rateLimitOnce = false;
          res.writeHead(429, { 'retry-after': '0' });
          return res.end();
        }
        if (state.failProductsWith) {
          res.writeHead(state.failProductsWith);
          return res.end(JSON.stringify({ message: 'denied', access_token: 'should-not-leak' }));
        }
        const page = Number(url.searchParams.get('page') ?? 1);
        const limit = Number(url.searchParams.get('limit') ?? 100);
        const slice = state.products.slice((page - 1) * limit, page * limit);
        res.writeHead(200, { 'content-type': 'application/json', total_count: String(state.products.length) });
        return res.end(JSON.stringify(slice));
      }
      res.writeHead(req.method === 'GET' ? 404 : 405);
      res.end();
    });
  });
  await new Promise<void>((r) => server.listen(0, '127.0.0.1', r));
  const port = (server.address() as AddressInfo).port;
  return { state, domain: `127.0.0.1:${port}`, close: () => new Promise<void>((r) => server.close(() => r())) };
}

export function ideasoftProduct(id: number, over: Record<string, unknown> = {}) {
  return {
    id,
    name: `Ürün ${id}`,
    fullName: `Ürün ${id}`,
    sku: `SKU-${id}`,
    barcode: null,
    stockAmount: 5,
    price1: 100 + id,
    currency: { id: 1, label: 'Türk Lirası', abbr: 'TL' },
    status: 1,
    brand: null,
    categories: [{ id: 10, name: 'Elektrikli El Aletleri' }],
    images: [],
    detail: { details: '<p>Açıklama</p>' },
    createdAt: '2026-01-01T10:00:00+03:00',
    updatedAt: '2026-06-01T10:00:00+03:00',
    ...over,
  };
}
