import { Redis } from 'ioredis';
import { env } from '../config/env.js';

export function createRedis() {
  if (!env.REDIS_URL) throw new Error('REDIS_URL tanımlı değil');
  return new Redis(env.REDIS_URL, { maxRetriesPerRequest: null, family: 0 /* Railway özel ağı IPv6 */ });
}
