import { Redis } from 'ioredis';
import { env } from '../config/env.js';

export function createRedis() {
  return new Redis(env.REDIS_URL, { maxRetriesPerRequest: null });
}
