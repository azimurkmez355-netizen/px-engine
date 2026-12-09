import 'dotenv/config';
import { z } from 'zod';

const schema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().default(4000),
  APP_URL: z.string().url(),
  API_URL: z.string().url(),
  DATABASE_URL: z.string().min(1),
  REDIS_URL: z.string().min(1),
  PX_ENCRYPTION_KEY: z
    .string()
    .refine((v) => Buffer.from(v, 'base64').length === 32, 'PX_ENCRYPTION_KEY 32 baytlık base64 olmalı'),
  SESSION_SECRET: z.string().min(32),
  ANTHROPIC_API_KEY: z.string().optional().transform((v) => (v ? v : undefined)),
  /** Testlerde senkron kuyruk kullanımı için */
  PX_INLINE_JOBS: z.string().optional(),
});

const parsed = schema.safeParse(process.env);
if (!parsed.success) {
  // Değerleri değil yalnızca eksik/hatalı anahtar adlarını yazdır.
  const keys = parsed.error.issues.map((i) => i.path.join('.')).join(', ');
  throw new Error(`Geçersiz ortam yapılandırması: ${keys}`);
}

export const env = parsed.data;
export const isProd = env.NODE_ENV === 'production';
