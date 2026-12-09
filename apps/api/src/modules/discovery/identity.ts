import { analyzeGtin, type GtinAnalysis } from './gtin.js';
import { findBrand, findBrandInText, normalizeBrandText, type BrandDef } from './brands.js';

export interface IdentityInput {
  name: string;
  fullName?: string | null;
  sku?: string | null;
  barcode?: string | null;
  brandName?: string | null;
}

export interface IdentityResult {
  detectedBrand: string | null;
  brandSource: 'store_brand_field' | 'product_name' | null;
  knownBrand: boolean;
  detectedModel: string | null;
  modelCandidates: Array<{ value: string; reason: string }>;
  orderNumber: string | null;
  gtin: GtinAnalysis | null;
  notes: string[];
  /** Global eşleştirme denemesi için yeterli kimlik var mı */
  identifiable: boolean;
}

// Birim/teknik değer gibi görünen ve model numarası olmayan belirteçler
const UNIT_TOKEN = /^\d+([.,]\d+)?(v|w|ah|mm|cm|m|kg|g|nm|rpm|lt|l|hz|inç|inch|"|j|bar|db|mah|gb|tb|k)$/i;

function cleanModel(v: string) {
  return v.replace(/\s+/g, ' ').trim();
}

/**
 * Mağaza verisinden ürün kimliğini çıkarır. Çıktı TAHMİNDİR — "mağaza verisinden çıkarıldı"
 * olarak işaretlenir ve hiçbir zaman doğrulanmış bilgi olarak sunulmaz.
 */
export function analyzeIdentity(p: IdentityInput): IdentityResult {
  const notes: string[] = [];
  const text = [p.fullName, p.name].filter(Boolean).join(' ');

  let brandDef: BrandDef | null = null;
  let detectedBrand: string | null = null;
  let brandSource: IdentityResult['brandSource'] = null;

  if (p.brandName) {
    brandDef = findBrand(p.brandName);
    detectedBrand = brandDef?.name ?? p.brandName.trim();
    brandSource = 'store_brand_field';
    if (!brandDef) notes.push(`"${p.brandName}" marka sözlüğünde yok; mağazadaki yazımıyla kullanıldı.`);
  } else {
    brandDef = findBrandInText(text);
    if (brandDef) {
      detectedBrand = brandDef.name;
      brandSource = 'product_name';
      notes.push('Marka alanı boş; marka ürün adından tespit edildi.');
    } else {
      notes.push('Marka tespit edilemedi.');
    }
  }

  const candidates: Array<{ value: string; reason: string }> = [];
  let orderNumber: string | null = null;

  if (brandDef?.orderNumberPattern) {
    const m = (text + ' ' + (p.sku ?? '')).match(brandDef.orderNumberPattern);
    if (m?.[1]) orderNumber = m[1].replace(/\s/g, '');
  }

  // Marka adını metinden çıkararak model aramasını yap
  let searchText = text;
  if (detectedBrand) {
    const re = new RegExp(normalizeBrandText(detectedBrand).replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'ig');
    searchText = searchText.replace(re, ' ');
  }

  if (brandDef) {
    for (const pat of brandDef.modelPatterns) {
      const m = searchText.match(pat);
      if (m?.[1] && !UNIT_TOKEN.test(m[1].replace(/\s/g, ''))) {
        candidates.push({ value: cleanModel(m[1]), reason: `${brandDef.name} model kalıbı (ürün adı)` });
        break;
      }
    }
  }

  // Genel kalıp: harf + rakam karışık, birim olmayan belirteçler
  for (const tok of searchText.split(/[\s,;()/]+/)) {
    const t = tok.replace(/^[^A-Za-z0-9]+|[^A-Za-z0-9-]+$/g, '');
    if (t.length < 4 || t.length > 20) continue;
    if (!/[A-Za-z]/.test(t) || !/\d/.test(t)) continue;
    if (UNIT_TOKEN.test(t)) continue;
    if (candidates.some((c) => c.value.replace(/\s/g, '') === t)) continue;
    candidates.push({ value: t.toUpperCase(), reason: 'Harf-rakam belirteci (ürün adı)' });
  }

  if (p.sku && /[A-Za-z]/.test(p.sku) && /\d/.test(p.sku) && p.sku.length <= 24) {
    if (!candidates.some((c) => c.value === p.sku)) candidates.push({ value: p.sku, reason: 'Mağaza stok kodu (SKU) — mağazaya özel olabilir' });
  }

  const gtin = analyzeGtin(p.barcode);
  if (!p.barcode) notes.push('Barkod alanı boş.');
  else if (gtin && !gtin.checksumValid) notes.push(...gtin.notes);
  else if (gtin?.restrictedCirculation) notes.push(...gtin.notes);

  const validGtin = !!gtin?.checksumValid && !gtin.restrictedCirculation;
  const detectedModel = candidates[0]?.value ?? null;
  if (!detectedModel) notes.push('Model numarası çıkarılamadı.');

  return {
    detectedBrand,
    brandSource,
    knownBrand: !!brandDef,
    detectedModel,
    modelCandidates: candidates.slice(0, 5),
    orderNumber,
    gtin,
    notes,
    identifiable: validGtin || (!!detectedBrand && !!detectedModel),
  };
}

export function keyOf(s: string) {
  return normalizeBrandText(s).replace(/[^a-z0-9ğüşöçı]+/g, '');
}
