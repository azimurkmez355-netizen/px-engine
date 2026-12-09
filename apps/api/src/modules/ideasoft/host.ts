import { isIP } from 'node:net';
import { ideasoftConfig } from './config.js';
import { prisma } from '../../lib/prisma.js';
import { assertPublicHost, fetchWithTimeout } from './net.js';

/**
 * Kullanıcının girdiği mağaza adresini normalize eder ve SSRF'e karşı doğrular.
 * Yalnızca genel internet alan adlarına (https) izin verilir.
 */
export function normalizeStoreDomain(input: string): string {
  let v = input.trim().toLowerCase();
  v = v.replace(/^https?:\/\//, '').replace(/\/.*$/, '');
  if (ideasoftConfig.allowInsecureHosts) return v;
  const host = v.replace(/:\d+$/, '');
  if (v !== host) throw new Error('Port belirtilemez');
  if (isIP(host)) throw new Error('IP adresi yerine mağaza alan adı girin');
  if (!/^(?=.{4,253}$)([a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$/.test(host)) {
    throw new Error('Geçerli bir alan adı girin (ör. www.ustapazar.com)');
  }
  if (/(^|\.)(localhost|local|internal|lan|home|corp)$/.test(host)) throw new Error('Yerel ağ adreslerine izin verilmez');
  return host;
}

export function storeBaseUrl(domain: string): string {
  const scheme = ideasoftConfig.allowInsecureHosts && /^(localhost|127\.)/.test(domain) ? 'http' : 'https';
  return `${scheme}://${domain}`;
}

/**
 * Mağaza özel alan adıyla girildiyse (ör. www.ustapazar.com) IdeaSoft paneli asıl adrese
 * (ör. ustapazar.myideasoft.com) geçer ve bu geçişte sorgu parametreleri düşer
 * ("client_id: Bu alan, eksik" hatası). Geçiş iki biçimde olabilir:
 *  1. HTTP yönlendirmesi (3xx Location),
 *  2. panelin başlangıç betiği /admin-app/init:
 *       if(location.hostname != 'ustapazar.myideasoft.com'){ window.location.href = ... + location.pathname }
 *     (UstaPazar'da 2026-12-09'da bu biçim gözlendi).
 * İkisi de yalnızca GET ile, https ve genel internet adreslerinde, en çok 3 adımda izlenir.
 */
const INIT_HOST_RE = /location\.hostname\s*!==?\s*['"]([a-z0-9.-]+(?::\d+)?)['"]/i;

async function initScriptHost(host: string): Promise<string | null> {
  const res = await fetchWithTimeout(`${storeBaseUrl(host)}/admin-app/init`, { method: 'GET' }, 10_000);
  if (res.status !== 200) return null;
  const text = (await res.text()).slice(0, 20_000);
  const m = INIT_HOST_RE.exec(text);
  return m ? m[1]!.toLowerCase() : null;
}

export async function discoverApiHost(domain: string): Promise<string> {
  let host = domain;
  for (let hop = 0; hop < 3; hop++) {
    await assertPublicHost(host);
    const res = await fetchWithTimeout(`${storeBaseUrl(host)}${ideasoftConfig.authorizePath}`, { method: 'GET' }, 10_000);
    const loc = res.headers.get('location');
    if (res.status >= 300 && res.status < 400 && loc) {
      let next: URL;
      try {
        next = new URL(loc, storeBaseUrl(host));
      } catch {
        break;
      }
      const insecureOk = ideasoftConfig.allowInsecureHosts && next.protocol === 'http:';
      if ((next.protocol !== 'https:' && !insecureOk) || next.host === host) break;
      host = normalizeStoreDomain(next.host);
      continue;
    }
    const canonical = await initScriptHost(host).catch(() => null);
    if (!canonical || canonical === host) break;
    host = normalizeStoreDomain(canonical);
  }
  return host;
}

/** Mağazanın API alan adı; bilinmiyorsa (ya da fresh=true ise) bulunur ve saklanır. Bulunamazsa girilen alan adı kullanılır. */
export async function apiHostFor(store: { id: string; domain: string; apiHost?: string | null }, fresh = false): Promise<string> {
  if (store.apiHost && !fresh) return store.apiHost;
  let host: string;
  try {
    host = await discoverApiHost(store.domain);
  } catch {
    return store.apiHost ?? store.domain; // ağ hatası: kalıcı yazma, bir sonraki denemede yeniden bulunur
  }
  if (host !== store.apiHost) await prisma.store.update({ where: { id: store.id }, data: { apiHost: host } });
  store.apiHost = host;
  return host;
}
