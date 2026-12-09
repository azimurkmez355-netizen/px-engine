import 'dotenv/config';
import { z } from 'zod';

/**
 * Railway'de yalnızca DATABASE_URL zorunludur:
 * - APP_URL / API_URL verilmezse RAILWAY_PUBLIC_DOMAIN'den türetilir.
 * - REDIS_URL verilmezse işler aynı süreç içinde çalışır.
 * - SESSION_SECRET verilmezse ilk açılışta üretilip veritabanında saklanır (bkz. secrets.ts).
 * - PX_ENCRYPTION_KEY verilmezse uygulama çalışır, ancak mağaza API bilgileri kaydedilemez
 *   (şifreleme anahtarı şifreli verinin yanında saklanmaz).
 */
const railwayDomain = process.env.RAILWAY_PUBLIC_DOMAIN;
const servesWeb = !!process.env.WEB_DIST;
const port = process.env.PORT ?? '4000';
const base = railwayDomain ? `https://${railwayDomain}` : servesWeb ? `http://localhost:${port}` : null;
const defaultAppUrl = base ?? 'http://localhost:5173';
const defaultApiUrl = base ? `${base}${servesWeb ? '/api' : ''}` : 'http://localhost:4000';

const opt = z.string().optional().transform((v) => (v ? v : undefined));

const schema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().default(4000),
  APP_URL: z.string().url().default(defaultAppUrl),
  API_URL: z.string().url().default(defaultApiUrl),
  DATABASE_URL: z.string().min(1),
  REDIS_URL: opt,
  PX_ENCRYPTION_KEY: opt.refine((v) => !v || Buffer.from(v, 'base64').length === 32, 'PX_ENCRYPTION_KEY 32 baytlık base64 olmalı'),
  SESSION_SECRET: opt.refine((v) => !v || v.length >= 32, 'SESSION_SECRET en az 32 karakter olmalı'),
  ANTHROPIC_API_KEY: opt,
  /** Testlerde senkron kuyruk kullanımı için */
  PX_INLINE_JOBS: z.string().optional(),
});

const parsed = schema.safeParse(process.env);
if (!parsed.success) {
  // Değerleri değil yalnızca eksik/hatalı anahtar adlarını yazdır.
  const keys = parsed.error.issues.map((i) => i.path.join('.')).join(', ');
  const hint = keys.includes('DATABASE_URL')
    ? ' — Railway: projeye PostgreSQL ekleyin ve servise DATABASE_URL=${{Postgres.DATABASE_URL}} değişkenini girin.'
    : '';
  throw new Error(`Geçersiz ortam yapılandırması: ${keys}${hint}`);
}

export const env = parsed.data;
export const isProd = env.NODE_ENV === 'production';
/** Redis yoksa işler aynı süreçte arka planda çalışır. */
export const inProcessJobs = !env.REDIS_URL && env.PX_INLINE_JOBS !== '1';
export const encryptionConfigured = !!env.PX_ENCRYPTION_KEY;
