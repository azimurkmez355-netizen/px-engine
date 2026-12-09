import { Redis } from 'ioredis';
import { env } from '../config/env.js';

export function createRedis() {
  return new Redis(env.REDIS_URL, { maxRetriesPerRequest: null, family: 0 /* Railway özel ağı IPv6 */ });
}
