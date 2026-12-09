import { execSync } from 'node:child_process';

const TEST_DB = 'postgresql://px:px_dev_pw@localhost:5432/px_engine_test';

/**
 * Test veritabanına bekleyen migration'ları uygular ve planları yükler (yıkıcı değil).
 * Testler her çalıştırmada benzersiz firma/kullanıcı oluşturduğundan sıfırlama gerekmez.
 */
export default function setup() {
  const env = { ...process.env, DATABASE_URL: TEST_DB };
  execSync('npx prisma migrate deploy', { stdio: 'ignore', env });
  execSync('npx tsx prisma/seed.ts', { stdio: 'ignore', env });
}
