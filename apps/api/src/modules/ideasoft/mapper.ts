import { sha256 } from '../../lib/crypto.js';

export interface NormalizedImage {
  url: string | null;
  sortOrder: number | null;
  alt: string | null;
}

export interface NormalizedProduct {
  externalId: string;
  parentExternalId: string | null;
  name: string;
  fullName: string | null;
  sku: string | null;
  barcode: string | null;
  brandName: string | null;
  brandExternalId: string | null;
  categoryPath: string[];
  description: string | null;
  price: string | null;
  currency: string | null;
  stockAmount: string | null;
  externalStatus: string | null;
  images: NormalizedImage[];
  externalCreatedAt: Date | null;
  externalUpdatedAt: Date | null;
  presentFields: string[];
}

const str = (v: unknown): string | null => {
  if (v === null || v === undefined) return null;
  if (typeof v === 'string') return v.trim() || null;
  if (typeof v === 'number' || typeof v === 'boolean') return String(v);
  return null;
};

const obj = (v: unknown): Record<string, unknown> | null =>
  v && typeof v === 'object' && !Array.isArray(v) ? (v as Record<string, unknown>) : null;

const date = (v: unknown): Date | null => {
  const s = str(v);
  if (!s) return null;
  const d = new Date(s);
  return Number.isNaN(d.getTime()) ? null : d;
};

const num = (v: unknown): string | null => {
  if (typeof v === 'number' && Number.isFinite(v)) return String(v);
  if (typeof v === 'string' && v.trim() && Number.isFinite(Number(v))) return v.trim();
  return null;
};

function pickImageUrl(img: Record<string, unknown>): string | null {
  // Yalnızca API'nin açıkça verdiği URL alanları kullanılır; URL tahmin edilerek üretilmez.
  for (const k of ['originalUrl', 'url', 'imageUrl', 'thumbUrl']) {
    const v = str(img[k]);
    if (v && /^(https?:)?\/\//.test(v)) return v.startsWith('//') ? `https:${v}` : v;
  }
  return null;
}

/**
 * IdeaSoft ürün nesnesini PX Engine modeline dönüştürür.
 * Alan adları IdeaSoft Admin API ürün nesnesine göredir (id, name, fullName, sku, barcode,
 * price1, currency, stockAmount, status, brand, categories, images, detail, parent,
 * createdAt, updatedAt). Yanıtta bulunmayan alanlar null kalır; uydurulmaz.
 */
export function mapIdeasoftProduct(raw: Record<string, unknown>): NormalizedProduct {
  const externalId = str(raw.id);
  if (!externalId) throw new Error('Ürün kimliği (id) yok');
  const brand = obj(raw.brand);
  const currency = obj(raw.currency);
  const parent = obj(raw.parent);
  const detail = obj(raw.detail);

  const categories = Array.isArray(raw.categories) ? raw.categories : [];
  const categoryPath = categories
    .map((c) => str(obj(c)?.name))
    .filter((v): v is string => !!v);

  const images: NormalizedImage[] = (Array.isArray(raw.images) ? raw.images : [])
    .map((i) => obj(i))
    .filter((i): i is Record<string, unknown> => !!i)
    .map((i) => ({
      url: pickImageUrl(i),
      sortOrder: typeof i.sortOrder === 'number' ? i.sortOrder : null,
      alt: str(i.alt) ?? null,
    }));

  const status = raw.status;
  return {
    externalId,
    parentExternalId: str(parent?.id) ?? (typeof raw.parent === 'number' ? String(raw.parent) : null),
    name: str(raw.name) ?? str(raw.fullName) ?? `Ürün #${externalId}`,
    fullName: str(raw.fullName),
    sku: str(raw.sku),
    barcode: str(raw.barcode),
    brandName: str(brand?.name),
    brandExternalId: str(brand?.id),
    categoryPath,
    description: str(detail?.details) ?? str(raw.description),
    price: num(raw.price1 ?? raw.price),
    currency: str(currency?.abbr) ?? str(currency?.label) ?? (typeof raw.currency === 'string' ? raw.currency : null),
    stockAmount: num(raw.stockAmount),
    externalStatus: status === 1 || status === true ? 'active' : status === 0 || status === false ? 'passive' : str(status),
    images,
    externalCreatedAt: date(raw.createdAt),
    externalUpdatedAt: date(raw.updatedAt),
    presentFields: Object.keys(raw).sort(),
  };
}

/** Değişiklik takibinde karşılaştırılan alanlar */
export const TRACKED_FIELDS = [
  'parentExternalId', 'name', 'fullName', 'sku', 'barcode', 'brandName', 'brandExternalId',
  'categoryPath', 'description', 'price', 'currency', 'stockAmount', 'externalStatus', 'images',
] as const satisfies readonly (keyof NormalizedProduct)[];

export function contentHash(p: NormalizedProduct): string {
  const subset = Object.fromEntries(TRACKED_FIELDS.map((k) => [k, p[k]]));
  return sha256(JSON.stringify(subset));
}

export function diffFields(before: Record<string, unknown>, after: NormalizedProduct): string[] {
  return TRACKED_FIELDS.filter((k) => JSON.stringify(normalizeForDiff(before[k])) !== JSON.stringify(normalizeForDiff(after[k])));
}

function normalizeForDiff(v: unknown): unknown {
  if (v === undefined) return null;
  // Prisma Decimal → string
  if (v && typeof v === 'object' && 'toFixed' in (v as object) && typeof (v as { toString: () => string }).toString === 'function') {
    return String(Number((v as { toString: () => string }).toString()));
  }
  if (typeof v === 'string' && /^-?\d+(\.\d+)?$/.test(v)) return String(Number(v));
  return v;
}
