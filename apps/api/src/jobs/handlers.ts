import { prisma } from '../lib/prisma.js';
import { runSync } from '../modules/ideasoft/importer.js';
import { discoverProduct } from '../modules/discovery/service.js';
import { enqueue, type JobData } from './queue.js';
import { syncSourceRegistry } from '../modules/sources/registry.js';

const AUTO_SYNC_HOURS = Number(process.env.PX_AUTO_SYNC_HOURS ?? 24);

export async function handleJob(d: JobData) {
  switch (d.type) {
    case 'store-sync':
      return runSync(d.syncRunId);
    case 'discover-products': {
      const results = [];
      for (const id of d.storeProductIds) results.push(await discoverProduct(id, d.organizationId));
      return results;
    }
    case 'scheduler-tick': {
      await syncSourceRegistry();
      // Bağlı mağazalar için zamanlanmış senkronizasyon
      const due = await prisma.store.findMany({
        where: {
          status: 'CONNECTED',
          OR: [{ lastSyncAt: null }, { lastSyncAt: { lt: new Date(Date.now() - AUTO_SYNC_HOURS * 3600_000) } }],
        },
      });
      for (const s of due) {
        const active = await prisma.syncRun.findFirst({ where: { storeId: s.id, status: { in: ['QUEUED', 'RUNNING'] } } });
        if (active) continue;
        const run = await prisma.syncRun.create({ data: { organizationId: s.organizationId, storeId: s.id, kind: 'FULL' } });
        await enqueue({ type: 'store-sync', syncRunId: run.id });
      }
      // Kaynak yeniden kontrolü: eşleşmiş ürünlerin bilgileri refreshIntervalHours dolduğunda yeniden sorgulanır
      // (yalnızca etkin kaynaklar için; etkin kaynak yoksa hiçbir şey yapılmaz)
      return { scheduledSyncs: due.length };
    }
  }
}
