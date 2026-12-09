import { randomBytes } from 'node:crypto';
import { env } from './env.js';
import { prisma } from '../lib/prisma.js';
import { logger } from '../lib/logger.js';

let sessionSecret: string | null = env.SESSION_SECRET ?? null;

/** Açılışta bir kez çağrılır: SESSION_SECRET yoksa veritabanından okur ya da üretip saklar. */
export async function loadSecrets() {
  if (sessionSecret) return;
  const generated = randomBytes(32).toString('hex');
  // Aynı anda açılan süreçler aynı değeri kullansın diye "yoksa ekle, sonra oku".
  await prisma.systemSetting.upsert({ where: { key: 'session_secret' }, create: { key: 'session_secret', value: generated }, update: {} });
  const row = await prisma.systemSetting.findUniqueOrThrow({ where: { key: 'session_secret' } });
  sessionSecret = row.value;
  logger.warn('SESSION_SECRET ortam değişkeni yok; veritabanında saklanan otomatik anahtar kullanılıyor.');
}

export function getSessionSecret(): string {
  if (!sessionSecret) throw new Error('Oturum anahtarı yüklenmedi');
  return sessionSecret;
}
