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
 * (ör. ustapazar.myideasoft.com) yönlendirir ve bu yönlendirme sorgu parametrelerini düşürür.
 * Bu yüzden /panel/auth bir kez (parametresiz, yalnızca GET) istenir ve yönlendirilen asıl
 * alan adı bulunur. Yalnızca https ve genel internet adreslerine izin verilir; en çok 3 adım.
 */
export async function discoverApiHost(domain: string): Promise<string> {
  let host = domain;
  for (let hop = 0; hop < 3; hop++) {
    await assertPublicHost(host);
    const res = await fetchWithTimeout(`${storeBaseUrl(host)}${ideasoftConfig.authorizePath}`, { method: 'GET' }, 10_000);
    const loc = res.headers.get('location');
    if (res.status < 300 || res.status >= 400 || !loc) break;
    let next: URL;
    try {
      next = new URL(loc, storeBaseUrl(host));
    } catch {
      break;
    }
    const insecureOk = ideasoftConfig.allowInsecureHosts && next.protocol === 'http:';
    if ((next.protocol !== 'https:' && !insecureOk) || next.host === host) break;
    host = normalizeStoreDomain(next.host);
  }
  return host;
}

/** Mağazanın API alan adı; bilinmiyorsa bulunur ve saklanır. Bulunamazsa girilen alan adı kullanılır. */
export async function apiHostFor(store: { id: string; domain: string; apiHost?: string | null }): Promise<string> {
  if (store.apiHost) return store.apiHost;
  let host = store.domain;
  try {
    host = await discoverApiHost(store.domain);
  } catch {
    return store.domain; // ağ hatası: kalıcı yazma, bir sonraki denemede yeniden bulunur
  }
  await prisma.store.update({ where: { id: store.id }, data: { apiHost: host } });
  return host;
}
