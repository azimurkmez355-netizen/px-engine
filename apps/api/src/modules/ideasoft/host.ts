import { isIP } from 'node:net';
import { ideasoftConfig } from './config.js';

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
