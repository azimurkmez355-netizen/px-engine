/**
 * Üretim giriş noktası.
 * - REDIS_URL varsa ve PX_EMBEDDED_WORKER=1 ise BullMQ işçisi aynı süreçte çalışır.
 * - REDIS_URL yoksa işler süreç içinde çalışır; saatlik zamanlayıcı burada kurulur.
 */
import { inProcessJobs } from './config/env.js';

await import('./server.js');

if (inProcessJobs) {
  const { prisma } = await import('./lib/prisma.js');
  const { logger } = await import('./lib/logger.js');
  const { enqueue } = await import('./jobs/queue.js');
  // Yeniden başlatmada yarım kalan süreç içi senkronizasyonlar dürüstçe "başarısız" işaretlenir.
  const stale = await prisma.syncRun.updateMany({
    where: { status: { in: ['QUEUED', 'RUNNING'] } },
    data: { status: 'FAILED', finishedAt: new Date(), errorCode: 'SERVER_RESTARTED', errorMessage: 'Sunucu yeniden başlatıldığı için senkronizasyon yarıda kaldı. Yeniden başlatabilirsiniz.' },
  });
  if (stale.count) logger.warn({ count: stale.count }, 'yarım kalan senkronizasyonlar kapatıldı');
  setInterval(() => void enqueue({ type: 'scheduler-tick' }), 3600_000).unref();
  logger.info('Redis tanımlı değil: işler süreç içinde çalışıyor');
} else if (process.env.PX_EMBEDDED_WORKER === '1') {
  await import('./jobs/worker.js');
}
export {};
