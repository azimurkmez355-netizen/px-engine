import type { VerificationLevel } from '@prisma/client';
import { prisma } from '../../lib/prisma.js';

export const LEVEL_RANK: Record<VerificationLevel, number> = {
  MANUFACTURER_OFFICIAL: 1,
  TRUSTED_PROVIDER: 2,
  AI_INFERRED: 3,
  UNVERIFIED: 4,
};

export const LEVEL_LABEL: Record<VerificationLevel, string> = {
  MANUFACTURER_OFFICIAL: 'Üreticinin resmî kaynağı',
  TRUSTED_PROVIDER: 'Güvenilir ve izinli veri sağlayıcısı',
  AI_INFERRED: 'AI tarafından çıkarılan tahmini bilgi',
  UNVERIFIED: 'Bilinmeyen / doğrulanamayan bilgi',
};

/** Değer karşılaştırması için normalizasyon (birim boşlukları, ondalık ayırıcı, büyük/küçük harf) */
export function normalizeValue(v: string, unit?: string | null) {
  return `${v} ${unit ?? ''}`.toLocaleLowerCase('tr').replace(',', '.').replace(/\s+/g, '').trim();
}

/**
 * Bilgileri kaynak kaydıyla birlikte ekler ve aynı anahtar için farklı kaynaklarda
 * farklı değer varsa her iki kaydı da CONFLICT olarak işaretler. Otomatik seçim yapılmaz.
 */
export async function recordFacts(
  globalProductId: string,
  facts: Array<{ key: string; label: string; value: string; unit?: string | null }>,
  src: { sourceId: string | null; sourceName: string; sourceType: string; sourceUrl: string | null; level: VerificationLevel; variantId?: string | null },
) {
  const now = new Date();
  for (const f of facts) {
    const existing = await prisma.fact.findMany({ where: { globalProductId, key: f.key, variantId: src.variantId ?? null } });
    const same = existing.find((e) => e.sourceName === src.sourceName);
    if (same) {
      await prisma.fact.update({ where: { id: same.id }, data: { value: f.value, unit: f.unit ?? null, checkedAt: now } });
    } else {
      await prisma.fact.create({
        data: {
          globalProductId,
          variantId: src.variantId ?? null,
          key: f.key,
          label: f.label,
          value: f.value,
          unit: f.unit ?? null,
          verificationLevel: src.level,
          sourceId: src.sourceId,
          sourceName: src.sourceName,
          sourceType: src.sourceType,
          sourceUrl: src.sourceUrl,
          checkedAt: now,
        },
      });
    }
    await refreshConflicts(globalProductId, f.key, src.variantId ?? null);
  }
}

export async function refreshConflicts(globalProductId: string, key: string, variantId: string | null) {
  const all = await prisma.fact.findMany({ where: { globalProductId, key, variantId } });
  const distinct = new Set(all.map((f) => normalizeValue(f.value, f.unit)));
  const status = distinct.size > 1 ? 'CONFLICT' : 'NONE';
  await prisma.fact.updateMany({
    where: { globalProductId, key, variantId, conflictStatus: { not: 'RESOLVED' } },
    data: { conflictStatus: status },
  });
}
