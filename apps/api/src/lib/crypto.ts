import { createCipheriv, createDecipheriv, createHash, createHmac, randomBytes, timingSafeEqual } from 'node:crypto';
import { env } from '../config/env.js';
import { AppError } from './errors.js';
import { getSessionSecret } from '../config/secrets.js';

const KEY = env.PX_ENCRYPTION_KEY ? Buffer.from(env.PX_ENCRYPTION_KEY, 'base64') : null;

function key(): Buffer {
  if (!KEY) {
    throw new AppError(503, 'ENCRYPTION_NOT_CONFIGURED', 'Sunucuda şifreleme anahtarı (PX_ENCRYPTION_KEY) tanımlı değil; mağaza API bilgileri güvenli saklanamayacağı için kaydedilmedi.');
  }
  return KEY;
}
const VERSION = 'v1';

/** AES-256-GCM. Çıktı: v1.<iv>.<tag>.<ciphertext> (base64url) */
export function encryptSecret(plain: string): string {
  const iv = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', key(), iv);
  const ct = Buffer.concat([cipher.update(plain, 'utf8'), cipher.final()]);
  const tag = cipher.getAuthTag();
  return [VERSION, iv.toString('base64url'), tag.toString('base64url'), ct.toString('base64url')].join('.');
}

export function decryptSecret(payload: string): string {
  const [ver, iv, tag, ct] = payload.split('.');
  if (ver !== VERSION || !iv || !tag || !ct) throw new Error('Desteklenmeyen şifreli veri biçimi');
  const decipher = createDecipheriv('aes-256-gcm', key(), Buffer.from(iv, 'base64url'));
  decipher.setAuthTag(Buffer.from(tag, 'base64url'));
  return Buffer.concat([decipher.update(Buffer.from(ct, 'base64url')), decipher.final()]).toString('utf8');
}

export function randomToken(bytes = 32): string {
  return randomBytes(bytes).toString('base64url');
}

/** Oturum / davet / OAuth state belirteçleri veritabanında yalnızca HMAC özeti olarak tutulur. */
export function hashToken(token: string): string {
  return createHmac('sha256', getSessionSecret()).update(token).digest('hex');
}

export function sha256(data: string): string {
  return createHash('sha256').update(data).digest('hex');
}

export function safeEqual(a: string, b: string): boolean {
  const ab = Buffer.from(a);
  const bb = Buffer.from(b);
  return ab.length === bb.length && timingSafeEqual(ab, bb);
}

/** Bir sırrı kullanıcıya göstermek için maskeler: "abcd…wxyz" */
export function maskSecret(value: string): string {
  if (value.length <= 8) return '••••';
  return `${value.slice(0, 4)}…${value.slice(-2)}`;
}
