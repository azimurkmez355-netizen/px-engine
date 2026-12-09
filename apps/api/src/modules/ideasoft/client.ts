import { prisma } from '../../lib/prisma.js';
import { ideasoftConfig } from './config.js';
import { IdeasoftError } from './errors.js';
import { apiHostFor, storeBaseUrl } from './host.js';
import { assertPublicHost, fetchWithTimeout } from './net.js';
import { getAccessToken, refreshAccessToken } from './oauth.js';

type Method = 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';

export interface PageResult<T> {
  items: T[];
  /** API toplam kayıt sayısını bildiriyorsa (başlık veya gövde), aksi halde null */
  total: number | null;
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/**
 * IdeaSoft Admin API istemcisi.
 *
 * Güvenlik: Varsayılan olarak yalnızca GET isteklerine izin verir. GET dışındaki her istek,
 * mağaza READ_WRITE moduna alınmış VE firma sahibi tarafından onaylanmış olmadıkça
 * READ_ONLY_VIOLATION hatasıyla engellenir. Bu sürümde mağazaya yazan hiçbir işlem yoktur.
 */
export class IdeasoftClient {
  private lastRequestAt = 0;
  private host: string | null = null;

  constructor(
    private readonly store: { id: string; domain: string; apiHost?: string | null; accessMode: 'READ_ONLY' | 'READ_WRITE'; writeApprovedAt: Date | null },
    private readonly opts: { minIntervalMs?: number; sleep?: (ms: number) => Promise<void> } = {},
  ) {}

  static async forStore(storeId: string) {
    const s = await prisma.store.findUniqueOrThrow({ where: { id: storeId } });
    return new IdeasoftClient(s);
  }

  private assertMethodAllowed(method: Method) {
    if (method === 'GET') return;
    if (this.store.accessMode !== 'READ_WRITE' || !this.store.writeApprovedAt) {
      throw new IdeasoftError('READ_ONLY_VIOLATION', `${method} engellendi`);
    }
  }

  private async throttle() {
    const min = this.opts.minIntervalMs ?? ideasoftConfig.minRequestIntervalMs;
    const wait = this.lastRequestAt + min - Date.now();
    if (wait > 0) await (this.opts.sleep ?? sleep)(wait);
    this.lastRequestAt = Date.now();
  }

  async request(method: Method, path: string, query: Record<string, string | number> = {}): Promise<{ data: unknown; headers: Headers }> {
    this.assertMethodAllowed(method);
    if (!this.host) {
      this.host = await apiHostFor(this.store);
      await assertPublicHost(this.host);
    }
    const url = new URL(`${ideasoftConfig.apiBasePath}${path}`, storeBaseUrl(this.host));
    for (const [k, v] of Object.entries(query)) url.searchParams.set(k, String(v));

    let token = await getAccessToken(this.store.id);
    let refreshed = false;

    for (let attempt = 0; ; attempt++) {
      await this.throttle();
      let res: Response;
      try {
        res = await fetchWithTimeout(url.toString(), {
          method,
          headers: { authorization: `Bearer ${token}`, accept: 'application/json' },
        });
      } catch (e) {
        if (attempt < ideasoftConfig.maxRetries) {
          await (this.opts.sleep ?? sleep)(backoff(attempt));
          continue;
        }
        throw e;
      }

      if (res.status === 401 && !refreshed) {
        refreshed = true;
        token = await refreshAccessToken(this.store.id);
        continue;
      }
      if (res.ok) {
        const text = await res.text();
        try {
          return { data: text ? JSON.parse(text) : null, headers: res.headers };
        } catch {
          throw new IdeasoftError('INVALID_RESPONSE', 'Yanıt JSON değil', res.status);
        }
      }

      const err = mapStatus(res);
      await res.body?.cancel().catch(() => undefined);
      if (err.retryable && attempt < ideasoftConfig.maxRetries) {
        await (this.opts.sleep ?? sleep)(err.retryAfterMs ?? backoff(attempt));
        continue;
      }
      throw err;
    }
  }

  /** Sayfalı ürün listesi. IdeaSoft sayfalama: page (1'den başlar) + limit. */
  async listProducts(page: number, limit = ideasoftConfig.pageSize): Promise<PageResult<Record<string, unknown>>> {
    const { data, headers } = await this.request('GET', ideasoftConfig.productsPath, { page, limit, sort: 'id' });
    return normalizePage(data, headers);
  }

  /**
   * Mağazadaki ürün sayısı (GET /products/count — seovisi'nin UstaPazar'da kullandığı yol).
   * Yanıt sayı, metin ya da {count: n} olabilir. Okunamazsa null: sayfalama yine eksik sayfayla biter.
   */
  async countProducts(): Promise<number | null> {
    try {
      const { data } = await this.request('GET', `${ideasoftConfig.productsPath}/count`);
      return parseCount(data);
    } catch (e) {
      if (e instanceof IdeasoftError && ['ENDPOINT_NOT_FOUND', 'INVALID_RESPONSE'].includes(e.code)) return null;
      throw e;
    }
  }
}

export function parseCount(data: unknown): number | null {
  if (typeof data === 'number' && Number.isFinite(data)) return Math.trunc(data);
  if (typeof data === 'string' && /^\d+$/.test(data.trim())) return Number(data.trim());
  if (data && typeof data === 'object') {
    for (const v of Object.values(data as Record<string, unknown>)) {
      if (typeof v === 'number' && Number.isFinite(v)) return Math.trunc(v);
    }
  }
  return null;
}

function backoff(attempt: number) {
  return Math.min(30_000, 1000 * 2 ** attempt) + Math.floor(Math.random() * 250);
}

function mapStatus(res: Response): IdeasoftError {
  const s = res.status;
  if (s === 401) return new IdeasoftError('AUTH_INVALID', 'HTTP 401', s);
  if (s === 403) return new IdeasoftError('PERMISSION_DENIED', 'HTTP 403', s);
  if (s === 404) return new IdeasoftError('ENDPOINT_NOT_FOUND', 'HTTP 404', s);
  if (s === 429) {
    const ra = Number(res.headers.get('retry-after'));
    return new IdeasoftError('RATE_LIMITED', 'HTTP 429', s, Number.isFinite(ra) && ra > 0 ? ra * 1000 : undefined);
  }
  if (s >= 500) return new IdeasoftError('UPSTREAM_ERROR', `HTTP ${s}`, s);
  if (s >= 300 && s < 400) return new IdeasoftError('ENDPOINT_NOT_FOUND', `Yönlendirme (HTTP ${s}) — mağaza adresini kontrol edin`, s);
  return new IdeasoftError('INVALID_RESPONSE', `HTTP ${s}`, s);
}

/** Liste yanıtı dizi veya {data|items|...} nesnesi olabilir; toplam sayı başlıkta olabilir. */
export function normalizePage(data: unknown, headers: Headers): PageResult<Record<string, unknown>> {
  let items: unknown;
  let total: number | null = null;
  if (Array.isArray(data)) items = data;
  else if (data && typeof data === 'object') {
    const o = data as Record<string, unknown>;
    items = o.data ?? o.items ?? o.products ?? o.results;
    const t = o.total ?? o.totalCount ?? o.total_count ?? o.count;
    if (typeof t === 'number') total = t;
  }
  if (!Array.isArray(items)) throw new IdeasoftError('INVALID_RESPONSE', 'Ürün listesi bulunamadı');
  for (const h of ['total_count', 'x-total-count', 'total-count', 'x-total']) {
    const v = headers.get(h);
    if (v && Number.isFinite(Number(v))) {
      total = Number(v);
      break;
    }
  }
  return { items: items.filter((i): i is Record<string, unknown> => !!i && typeof i === 'object'), total };
}
