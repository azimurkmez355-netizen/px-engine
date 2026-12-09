import { Worker } from 'bullmq';
import { createRedis } from '../lib/redis.js';
import { logger } from '../lib/logger.js';
import { QUEUE_NAME, getQueue, type JobData } from './queue.js';
import { handleJob } from './handlers.js';
import { syncSourceRegistry } from '../modules/sources/registry.js';

import { loadSecrets } from '../config/secrets.js';

await loadSecrets();
await syncSourceRegistry();

const worker = new Worker<JobData>(
  QUEUE_NAME,
  async (job) => {
    logger.info({ jobId: job.id, type: job.data.type }, 'job started');
    return handleJob(job.data);
  },
  { connection: createRedis(), concurrency: 4 },
);

worker.on('completed', (job) => logger.info({ jobId: job.id, type: job.data.type }, 'job completed'));
worker.on('failed', (job, err) => logger.error({ jobId: job?.id, type: job?.data.type, err: err.message }, 'job failed'));

// Saatlik zamanlayıcı: otomatik senkronizasyon ve kaynak kontrolü
await getQueue().upsertJobScheduler('scheduler-tick', { every: 3600_000 }, { name: 'scheduler-tick', data: { type: 'scheduler-tick' } });

logger.info('PX Engine worker hazır');

const shutdown = async () => {
  await worker.close();
  process.exit(0);
};
process.on('SIGTERM', shutdown);
process.on('SIGINT', shutdown);
