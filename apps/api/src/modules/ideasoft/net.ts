import { lookup } from 'node:dns/promises';
import { isIP } from 'node:net';
import { ideasoftConfig } from './config.js';
import { IdeasoftError } from './errors.js';

function isPrivate(ip: string): boolean {
  if (isIP(ip) === 6) {
    const v = ip.toLowerCase();
    return v === '::1' || v.startsWith('fc') || v.startsWith('fd') || v.startsWith('fe80') || v.startsWith('::ffff:127.') || v === '::';
  }
  const [a, b] = ip.split('.').map(Number) as [number, number];
  return (
    a === 10 || a === 127 || a === 0 ||
    (a === 169 && b === 254) ||
    (a === 172 && b >= 16 && b <= 31) ||
    (a === 192 && b === 168) ||
    (a === 100 && b >= 64 && b <= 127)
  );
}

/** DNS çözümlemesi özel ağ adresine çıkıyorsa isteği engeller (SSRF koruması). */
export async function assertPublicHost(host: string) {
  if (ideasoftConfig.allowInsecureHosts) return;
  try {
    const addrs = await lookup(host.replace(/:\d+$/, ''), { all: true });
    if (addrs.some((a) => isPrivate(a.address))) {
      throw new IdeasoftError('NETWORK_ERROR', 'Alan adı özel bir ağ adresine çözümleniyor');
    }
  } catch (e) {
    if (e instanceof IdeasoftError) throw e;
    throw new IdeasoftError('NETWORK_ERROR', 'Alan adı çözümlenemedi');
  }
}

export async function fetchWithTimeout(url: string, init: RequestInit, timeoutMs = ideasoftConfig.requestTimeoutMs) {
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    return await fetch(url, { ...init, signal: ctrl.signal, redirect: 'manual' });
  } catch {
    throw new IdeasoftError('NETWORK_ERROR', 'İstek zaman aşımına uğradı veya bağlantı kurulamadı');
  } finally {
    clearTimeout(t);
  }
}
