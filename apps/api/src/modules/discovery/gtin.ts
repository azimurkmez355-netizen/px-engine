export type GtinKind = 'GTIN8' | 'UPC_A' | 'EAN13' | 'GTIN14';

export interface GtinAnalysis {
  input: string;
  normalized: string | null;
  kind: GtinKind | null;
  checksumValid: boolean;
  /** 20-29 / 02 / 04 önekleri: mağaza içi (restricted circulation) kodlar — global eşleştirmede kullanılamaz */
  restrictedCirculation: boolean;
  /** GS1 önekinin ait olduğu GS1 üye kuruluşu. Ürünün üretim ülkesini GÖSTERMEZ. */
  gs1PrefixRegion: string | null;
  notes: string[];
}

const KIND_BY_LEN: Record<number, GtinKind> = { 8: 'GTIN8', 12: 'UPC_A', 13: 'EAN13', 14: 'GTIN14' };

export function gtinCheckDigitValid(code: string): boolean {
  if (!/^\d+$/.test(code)) return false;
  const digits = code.split('').map(Number);
  const check = digits.pop()!;
  let sum = 0;
  // Sağdan başlayarak 3,1,3,1... ağırlıkları
  for (let i = digits.length - 1, w = 3; i >= 0; i--, w = w === 3 ? 1 : 3) sum += digits[i]! * w;
  return (10 - (sum % 10)) % 10 === check;
}

// Seçilmiş GS1 önek aralıkları (bilgilendirme amaçlı)
const PREFIXES: Array<[number, number, string]> = [
  [0, 19, 'GS1 US'], [30, 39, 'GS1 Fransa'], [400, 440, 'GS1 Almanya'], [450, 459, 'GS1 Japonya'],
  [490, 499, 'GS1 Japonya'], [500, 509, 'GS1 Birleşik Krallık'], [540, 549, 'GS1 Belçika & Lüksemburg'],
  [560, 560, 'GS1 Portekiz'], [690, 699, 'GS1 Çin'], [760, 769, 'GS1 İsviçre'], [800, 839, 'GS1 İtalya'],
  [840, 849, 'GS1 İspanya'], [868, 869, 'GS1 Türkiye'], [870, 879, 'GS1 Hollanda'], [880, 880, 'GS1 Güney Kore'],
  [885, 885, 'GS1 Tayland'], [890, 890, 'GS1 Hindistan'], [893, 893, 'GS1 Vietnam'], [900, 919, 'GS1 Avusturya'],
  [930, 939, 'GS1 Avustralya'], [471, 471, 'GS1 Tayvan'], [489, 489, 'GS1 Hong Kong'], [520, 521, 'GS1 Yunanistan'],
  [590, 590, 'GS1 Polonya'], [594, 594, 'GS1 Romanya'], [599, 599, 'GS1 Macaristan'], [730, 739, 'GS1 İsveç'],
  [750, 750, 'GS1 Meksika'], [789, 790, 'GS1 Brezilya'], [859, 859, 'GS1 Çekya'], [955, 955, 'GS1 Malezya'],
];

export function analyzeGtin(input: string | null | undefined): GtinAnalysis | null {
  if (!input) return null;
  const raw = input.replace(/[\s-]/g, '');
  const res: GtinAnalysis = {
    input,
    normalized: null,
    kind: null,
    checksumValid: false,
    restrictedCirculation: false,
    gs1PrefixRegion: null,
    notes: [],
  };
  if (!/^\d+$/.test(raw)) {
    res.notes.push('Barkod yalnızca rakamlardan oluşmuyor; GTIN değil (mağaza içi kod olabilir).');
    return res;
  }
  const kind = KIND_BY_LEN[raw.length];
  if (!kind) {
    res.notes.push(`${raw.length} haneli kod geçerli bir GTIN uzunluğu değil.`);
    return res;
  }
  res.kind = kind;
  res.normalized = raw;
  res.checksumValid = gtinCheckDigitValid(raw);
  if (!res.checksumValid) res.notes.push('Kontrol hanesi hatalı.');

  const gtin13 = raw.padStart(14, '0').slice(1); // EAN-13 eşdeğeri
  const p3 = Number(gtin13.slice(0, 3));
  const p2 = Number(gtin13.slice(0, 2));
  if (kind !== 'GTIN8' && ((p3 >= 200 && p3 <= 299) || p2 === 2 || p2 === 4)) {
    res.restrictedCirculation = true;
    res.notes.push('Mağaza içi (restricted circulation) kod — global ürün eşleştirmesinde kullanılamaz.');
  } else if (kind !== 'GTIN8') {
    const hit = PREFIXES.find(([a, b]) => p3 >= a && p3 <= b);
    res.gs1PrefixRegion = hit ? hit[2] : null;
  }
  return res;
}
