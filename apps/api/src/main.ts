/** Üretim giriş noktası: API sunucusu; PX_EMBEDDED_WORKER=1 ise iş kuyruğu işçisi de aynı süreçte çalışır. */
await import('./server.js');
if (process.env.PX_EMBEDDED_WORKER === '1') await import('./jobs/worker.js');
export {};
