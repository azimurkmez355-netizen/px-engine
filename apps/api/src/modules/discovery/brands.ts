/**
 * Marka adlarının normalizasyonu için sözlük. Bu liste bir "doğrulama" kaynağı değildir;
 * yalnızca mağaza verisindeki yazım farklılıklarını (BOSCH / Bosch Professional / bosch)
 * tek bir anahtara indirger. Yeni markalar veri yapısı değişmeden eklenebilir.
 */
export interface BrandDef {
  key: string;
  name: string;
  aliases: string[];
  /** Model numarası çıkarma kalıpları (öncelik sırasına göre) */
  modelPatterns: RegExp[];
  /** Üretici sipariş numarası kalıbı (ör. Bosch 0 601 9H5 300) */
  orderNumberPattern?: RegExp;
}

export const BRANDS: BrandDef[] = [
  {
    key: 'bosch',
    name: 'Bosch',
    aliases: ['bosch', 'bosch professional', 'bosch diy', 'bosch home & garden', 'bosch home and garden'],
    modelPatterns: [/\b(G[A-Z]{1,3}\s?\d{1,3}(?:[,.]\d)?\s?V?-?\d{0,3}(?:\s?[A-Z]{1,4})?)\b/, /\b(PS[A-Z]\s?\d{2,4}(?:-\d+)?)\b/],
    orderNumberPattern: /\b([03]\s?6\d{2}\s?[0-9A-Z]{3}\s?[0-9A-Z]{3})\b/,
  },
  {
    key: 'makita',
    name: 'Makita',
    aliases: ['makita'],
    modelPatterns: [/\b([A-Z]{1,4}\d{3,5}[A-Z]{0,4}\d?[A-Z]{0,3})\b/],
  },
  {
    key: 'dewalt',
    name: 'DeWalt',
    aliases: ['dewalt', 'de walt', 'dewalt®'],
    modelPatterns: [/\b(D[CW][A-Z]?\d{3,4}[A-Z0-9]{0,4})\b/],
  },
  {
    key: 'tcl',
    name: 'TCL',
    aliases: ['tcl'],
    modelPatterns: [/\b(\d{2}[A-Z]\d{3,4}[A-Z]?)\b/],
  },
  { key: 'metabo', name: 'Metabo', aliases: ['metabo'], modelPatterns: [/\b([A-Z]{1,4}\s?\d{1,3}-\d{1,3}(?:\s?[A-Z]{1,4})?)\b/] },
  { key: 'milwaukee', name: 'Milwaukee', aliases: ['milwaukee'], modelPatterns: [/\b(M\d{2}\s?[A-Z]{2,6}(?:-\d{3}[A-Z]?)?)\b/] },
  { key: 'stanley', name: 'Stanley', aliases: ['stanley'], modelPatterns: [/\b(\d-\d{2}-\d{3})\b/, /\b(STHT\d{5})\b/] },
  { key: 'black-decker', name: 'Black+Decker', aliases: ['black+decker', 'black & decker', 'black decker', 'black and decker'], modelPatterns: [/\b([A-Z]{2,4}\d{3,5}[A-Z]{0,3})\b/] },
  { key: 'karcher', name: 'Kärcher', aliases: ['karcher', 'kärcher', 'kaercher'], modelPatterns: [/\b([A-Z]{1,3}\s?\d{1,2}(?:\/\d{1,3})?(?:\s?[A-Z]{1,4})?)\b/] },
  { key: 'samsung', name: 'Samsung', aliases: ['samsung'], modelPatterns: [/\b([A-Z]{2}\d{2}[A-Z0-9]{4,10})\b/] },
  { key: 'lg', name: 'LG', aliases: ['lg', 'lg electronics'], modelPatterns: [/\b(\d{2}[A-Z]{2,4}\d{2,4}[A-Z0-9]{0,6})\b/] },
  { key: 'philips', name: 'Philips', aliases: ['philips'], modelPatterns: [/\b([A-Z]{2,3}\d{4}\/\d{2})\b/] },
  { key: 'arcelik', name: 'Arçelik', aliases: ['arçelik', 'arcelik'], modelPatterns: [/\b(\d{4,5}\s?[A-Z]{1,4})\b/] },
  { key: 'vestel', name: 'Vestel', aliases: ['vestel'], modelPatterns: [/\b(\d{2}[A-Z]{1,3}\d{4,5}[A-Z]?)\b/] },
  { key: 'einhell', name: 'Einhell', aliases: ['einhell'], modelPatterns: [/\b([A-Z]{2}-[A-Z]{2}\s?\d{2,4}(?:\/\d)?(?:\s?[A-Za-z]{1,3})?)\b/] },
];

export function normalizeBrandText(s: string) {
  return s.toLocaleLowerCase('tr').replace(/[®™]/g, '').replace(/\s+/g, ' ').trim();
}

export function findBrand(text: string | null | undefined): BrandDef | null {
  if (!text) return null;
  const n = normalizeBrandText(text);
  return BRANDS.find((b) => b.aliases.includes(n)) ?? null;
}

/** Ürün adında geçen bir markayı bulur (yalnızca kelime sınırıyla). */
export function findBrandInText(text: string): BrandDef | null {
  const n = ` ${normalizeBrandText(text)} `;
  for (const b of BRANDS) {
    for (const a of b.aliases) {
      if (n.includes(` ${a} `)) return b;
    }
  }
  return null;
}
