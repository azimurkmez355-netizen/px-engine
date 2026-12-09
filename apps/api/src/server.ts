import { env } from './config/env.js';
import { buildApp } from './app.js';
import { syncSourceRegistry } from './modules/sources/registry.js';

const app = await buildApp();
await syncSourceRegistry();
await app.listen({ port: env.PORT, host: '0.0.0.0' });
