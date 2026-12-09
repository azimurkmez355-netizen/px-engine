import { describe, expect, it } from 'vitest';
import { analyzeGtin, gtinCheckDigitValid } from '../src/modules/discovery/gtin.js';
import { analyzeIdentity } from '../src/modules/discovery/identity.js';
import { mapIdeasoftProduct, contentHash, diffFields } from '../src/modules/ideasoft/mapper.js';
import { decryptSecret, encryptSecret } from '../src/lib/crypto.js';
import { scrubSecrets } from '../src/lib/logger.js';
import { computeEligibility } from '../src/modules/experiences/eligibility.js';
import { normalizePage } from '../src/modules/ideasoft/client.js';

describe('GTIN', () => {
  it('validates check digits', () => {
    expect(gtinCheckDigitValid('4006381333931')).toBe(true); // EAN-13 örnek
    expect(gtinCheckDigitValid('4006381333932')).toBe(false);
    expect(gtinCheckDigitValid('036000291452')).toBe(true); // UPC-A
    expect(gtinCheckDigitValid('96385074')).toBe(true); // GTIN-8
  });
  it('flags restricted circulation and GS1 prefix region', () => {
    expect(analyzeGtin('2001234567893')?.restrictedCirculation).toBe(true);
    const tr = analyzeGtin('8690000000002');
    expect(tr?.gs1PrefixRegion).toBe('GS1 Türkiye');
    expect(analyzeGtin('ABC-123')?.kind).toBeNull();
  });
});

describe('identity', () => {
  it('detects Bosch model and order number from store data', () => {
    const r = analyzeIdentity({ name: 'Bosch Professional GSB 18V-55 Akülü Darbeli Matkap 06019H5300', brandName: 'BOSCH', barcode: null, sku: null });
    expect(r.detectedBrand).toBe('Bosch');
    expect(r.detectedModel).toMatch(/GSB 18V-55/);
    expect(r.orderNumber).toBe('06019H5300');
    expect(r.identifiable).toBe(true);
  });
  it('detects brand from name when brand field is empty', () => {
    const r = analyzeIdentity({ name: 'Makita DHP482RFE Akülü Darbeli Vidalama 18V 3.0Ah' });
    expect(r.detectedBrand).toBe('Makita');
    expect(r.brandSource).toBe('product_name');
    expect(r.detectedModel).toBe('DHP482RFE');
  });
  it('does not treat units as model numbers', () => {
    const r = analyzeIdentity({ name: 'Matkap Ucu Seti 13mm 18V 2000W' });
    expect(r.detectedModel).toBeNull();
    expect(r.identifiable).toBe(false);
  });
  it('TCL television model', () => {
    const r = analyzeIdentity({ name: 'TCL 55C745 55" 4K QLED Google TV', brandName: 'TCL' });
    expect(r.detectedModel).toBe('55C745');
  });
});

describe('IdeaSoft mapper', () => {
  const raw = {
    id: 42, name: 'X', fullName: 'X Tam', sku: 'S1', barcode: '8690000000002', price1: 12.5, currency: { abbr: 'TL' },
    stockAmount: 3, status: 1, brand: { id: 7, name: 'Bosch' }, categories: [{ id: 1, name: 'A' }, { id: 2, name: 'B' }],
    images: [{ originalUrl: '//cdn.example.com/a.jpg', sortOrder: 1 }, { filename: 'b', extension: 'jpg' }],
    detail: { details: '<p>d</p>' }, parent: { id: 40 }, updatedAt: '2026-06-01T10:00:00+03:00',
  };
  it('maps known fields and never fabricates image URLs', () => {
    const n = mapIdeasoftProduct(raw);
    expect(n.externalId).toBe('42');
    expect(n.parentExternalId).toBe('40');
    expect(n.brandName).toBe('Bosch');
    expect(n.categoryPath).toEqual(['A', 'B']);
    expect(n.images[0]!.url).toBe('https://cdn.example.com/a.jpg');
    expect(n.images[1]!.url).toBeNull();
    expect(n.presentFields).toContain('price1');
    expect(n.price).toBe('12.5');
  });
  it('keeps missing fields null', () => {
    const n = mapIdeasoftProduct({ id: 1, name: 'Y' });
    expect(n.barcode).toBeNull();
    expect(n.description).toBeNull();
    expect(n.brandName).toBeNull();
  });
  it('detects changes through content hash and field diff', () => {
    const a = mapIdeasoftProduct(raw);
    const b = mapIdeasoftProduct({ ...raw, price1: 13 });
    expect(contentHash(a)).not.toBe(contentHash(b));
    expect(diffFields(a as unknown as Record<string, unknown>, b)).toEqual(['price']);
  });
});

describe('IdeaSoft page normalization', () => {
  it('reads total from header', () => {
    const r = normalizePage([{ id: 1 }], new Headers({ total_count: '120' }));
    expect(r.total).toBe(120);
    expect(r.items).toHaveLength(1);
  });
  it('accepts wrapped responses', () => {
    expect(normalizePage({ data: [{ id: 1 }], total: 5 }, new Headers()).total).toBe(5);
  });
});

describe('security helpers', () => {
  it('encrypts and decrypts secrets with authentication', () => {
    const e = encryptSecret('top-secret');
    expect(e).not.toContain('top-secret');
    expect(decryptSecret(e)).toBe('top-secret');
    const tampered = e.slice(0, -2) + (e.endsWith('A') ? 'BB' : 'AA');
    expect(() => decryptSecret(tampered)).toThrow();
  });
  it('scrubs tokens from messages', () => {
    const s = scrubSecrets('failed access_token=abc123&x=1 {"refresh_token":"zzz"} Bearer eyJhbGci.x.y');
    expect(s).not.toContain('abc123');
    expect(s).not.toContain('zzz');
    expect(s).not.toContain('eyJhbGci');
  });
});

describe('eligibility', () => {
  it('disables every module when product is not matched', () => {
    const r = computeEligibility({ matched: false, facts: [], assets: [], compat: [], sameCategoryPeers: 0, planFeatures: ['tech_lab'], aiConfigured: true });
    expect(r.every((m) => m.status !== 'available')).toBe(true);
  });
  it('does not enable box contents or AR without verified data', () => {
    const fact = (key: string, level: string, conflict = 'NONE') => ({ key, verificationLevel: level, conflictStatus: conflict }) as never;
    const r = computeEligibility({
      matched: true,
      facts: [fact('a', 'MANUFACTURER_OFFICIAL'), fact('b', 'TRUSTED_PROVIDER'), fact('c', 'MANUFACTURER_OFFICIAL'), fact('box_contents', 'AI_INFERRED')],
      assets: [],
      compat: [],
      sameCategoryPeers: 0,
      planFeatures: ['tech_lab', 'ar', 'model_3d', 'advisor'],
      aiConfigured: false,
    });
    const s = Object.fromEntries(r.map((m) => [m.key, m.status]));
    expect(s.tech_lab).toBe('available');
    expect(s.box_contents).toBe('missing_data');
    expect(s.ar).toBe('missing_data');
    expect(s.advisor).toBe('not_configured');
    expect(s.compare).toBe('plan_locked');
  });
});

describe('IdeaSoft products/count parsing', async () => {
  const { parseCount } = await import('../src/modules/ideasoft/client.js');
  it('accepts number, numeric text and {count} objects', () => {
    expect(parseCount(7303)).toBe(7303);
    expect(parseCount(' 42 ')).toBe(42);
    expect(parseCount({ count: 12 })).toBe(12);
    expect(parseCount({ total: 'x' })).toBeNull();
    expect(parseCount(null)).toBeNull();
  });
});
