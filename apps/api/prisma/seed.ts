import { PrismaClient } from '@prisma/client';

const prisma = new PrismaClient();

/**
 * Plan tanımları. Fiyatlar bilinçli olarak null bırakılmıştır: satış ekibi tarafından
 * veritabanında belirlenir (kodda sabit fiyat yoktur).
 */
const plans = [
  {
    code: 'starter', name: 'Starter', sortOrder: 1,
    description: 'Temel ürün deneyimleri, sınırlı ürün sayısı, AI danışman.',
    limits: { maxProducts: 500, maxStores: 1, maxUsers: 3, aiQuestionsPerMonth: 1000 },
    features: ['advisor'],
  },
  {
    code: 'growth', name: 'Growth', sortOrder: 2,
    description: 'Gelişmiş teknik laboratuvar, ürün karşılaştırma, daha yüksek AI limiti.',
    limits: { maxProducts: 5000, maxStores: 2, maxUsers: 10, aiQuestionsPerMonth: 10000 },
    features: ['advisor', 'tech_lab', 'compare'],
  },
  {
    code: 'business', name: 'Business', sortOrder: 3,
    description: '3D ve AR modülleri, gelişmiş analitik, API entegrasyonları.',
    limits: { maxProducts: 25000, maxStores: 5, maxUsers: 25, aiQuestionsPerMonth: 50000 },
    features: ['advisor', 'tech_lab', 'compare', 'model_3d', 'ar', 'api', 'advanced_analytics'],
  },
  {
    code: 'enterprise', name: 'Enterprise', sortOrder: 4,
    description: 'Özel entegrasyon, geniş katalog, gelişmiş erişim kontrolü, kurumsal destek.',
    limits: { maxProducts: null, maxStores: null, maxUsers: null, aiQuestionsPerMonth: null },
    features: ['advisor', 'tech_lab', 'compare', 'model_3d', 'ar', 'api', 'advanced_analytics', 'sso', 'custom_integration'],
  },
];

for (const p of plans) {
  await prisma.plan.upsert({ where: { code: p.code }, create: p, update: { name: p.name, description: p.description, limits: p.limits, features: p.features, sortOrder: p.sortOrder } });
}
console.log(`${plans.length} plan hazır.`);
await prisma.$disconnect();
