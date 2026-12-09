import { Queue } from 'bullmq';
import { env, inProcessJobs } from '../config/env.js';
import { logger } from '../lib/logger.js';
import { createRedis } from '../lib/redis.js';

export const QUEUE_NAME = 'px-jobs';

export type JobData =
  | { type: 'store-sync'; syncRunId: string }
  | { type: 'discover-products'; organizationId: string; storeProductIds: string[] }
  | { type: 'scheduler-tick' };

let queue: Queue<JobData> | null = null;
/** Testlerde işler kuyruğa alınmak yerine bu işleyiciye verilir */
let inlineHandler: ((d: JobData) => Promise<unknown>) | null = null;

export function setInlineHandler(h: typeof inlineHandler) {
  inlineHandler = h;
}

export function getQueue() {
  if (!queue) queue = new Queue<JobData>(QUEUE_NAME, { connection: createRedis() });
  return queue;
}

export async function enqueue(data: JobData, opts: { jobId?: string } = {}) {
  if (env.PX_INLINE_JOBS === '1') {
    if (inlineHandler) await inlineHandler(data);
    return;
  }
  if (inProcessJobs) {
    // Redis yok: iş aynı süreçte arka planda çalışır (istek beklemez).
    setImmediate(() => {
      import('./handlers.js')
        .then(({ handleJob }) => handleJob(data))
        .then(() => logger.info({ type: data.type }, 'job completed (in-process)'))
        .catch((err) => logger.error({ type: data.type, err: (err as Error).message }, 'job failed (in-process)'));
    });
    return;
  }
  await getQueue().add(data.type, data, {
    jobId: opts.jobId,
    attempts: 1,
    removeOnComplete: 1000,
    removeOnFail: 5000,
  });
}
