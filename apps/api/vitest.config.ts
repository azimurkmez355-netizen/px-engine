import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    environment: 'node',
    fileParallelism: false,
    testTimeout: 30_000,
    hookTimeout: 60_000,
    globalSetup: ['./test/global-setup.ts'],
    env: {
      NODE_ENV: 'test',
      DATABASE_URL: 'postgresql://px:px_dev_pw@localhost:5432/px_engine_test',
      PX_INLINE_JOBS: '1',
      IDEASOFT_ALLOW_INSECURE_HOSTS: '1',
      IDEASOFT_MIN_INTERVAL_MS: '0',
      IDEASOFT_PAGE_SIZE: '3',
      API_URL: 'http://localhost:4000',
      APP_URL: 'http://localhost:5173',
      PX_AUTH_RATE_LIMIT: '10000',
      PX_RATE_LIMIT: '100000',
    },
  },
});
