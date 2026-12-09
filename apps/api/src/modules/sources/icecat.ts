import type { SourceAdapter, SourceCandidate, SourceFact, SourceQuery } from './types.js';

/**
 * Open Icecat adapter'ı (lisanslı ürün bilgi sağlayıcısı).
 * Etkinleşmesi için ICECAT_USERNAME ortam değişkeni gerekir (icecat.biz hesabı).
 * Not: Yanıt şeması geliştirme ortamında canlı olarak test edilemedi; ilk gerçek
 * çağrıda alan eşlemesi doğrulanmalıdır. Ayrıştırma savunmacıdır, eksik alanları uydurmaz.
 */
export const icecatAdapter: SourceAdapter = {
  key: 'icecat-open',
  name: 'Open Icecat',
  kind: 'LICENSED_PROVIDER',
  connectionMethod: 'REST API (live.icecat.biz) — GTIN veya marka + üretici kodu ile',
  usagePermission:
    'Open Icecat içeriği, Icecat kullanım koşulları çerçevesinde yalnızca "Open" sponsorlu markalar için ücretsizdir; diğer markalar Full Icecat aboneliği gerektirir.',
  licenseNotes: 'Görseller ve metinler Icecat koşullarına göre kaynak gösterilerek kullanılmalıdır.',
  dataFields: ['marka', 'model', 'üretici kodu', 'GTIN', 'kategori', 'teknik özellikler', 'görseller', 'belgeler'],
  brands: [],
  verificationLevel: 'TRUSTED_PROVIDER',
  requirement: 'ICECAT_USERNAME ortam değişkeni (Icecat hesabı) gerekli.',
  isConfigured: () => !!process.env.ICECAT_USERNAME,
  async search(q: SourceQuery): Promise<SourceCandidate[]> {
    const u = new URL('https://live.icecat.biz/api');
    u.searchParams.set('UserName', process.env.ICECAT_USERNAME!);
    u.searchParams.set('Language', q.locale);
    if (q.gtin) u.searchParams.set('GTIN', q.gtin);
    else if (q.brand && (q.orderNumber || q.model)) {
      u.searchParams.set('Brand', q.brand);
      u.searchParams.set('ProductCode', (q.orderNumber ?? q.model)!);
    } else return [];

    const headers: Record<string, string> = { accept: 'application/json' };
    if (process.env.ICECAT_API_TOKEN) headers['api-token'] = process.env.ICECAT_API_TOKEN;
    const res = await fetch(u, { headers, signal: AbortSignal.timeout(20_000) });
    if (res.status === 404) return [];
    if (!res.ok) throw new Error(`Icecat HTTP ${res.status}`);
    const json = (await res.json()) as { data?: Record<string, any> };
    const d = json.data;
    const gi = d?.GeneralInfo;
    if (!gi) return [];

    const facts: SourceFact[] = [];
    for (const group of d.FeaturesGroups ?? []) {
      const gname = group?.FeatureGroup?.Name?.Value ?? null;
      for (const f of group?.Features ?? []) {
        const label = f?.Feature?.Name?.Value;
        const value = f?.PresentationValue ?? f?.Value;
        if (!label || value === undefined || value === null || value === '') continue;
        facts.push({
          key: `icecat.${f?.Feature?.ID ?? label}`,
          label: String(label),
          value: String(value),
          unit: f?.Feature?.Measure?.Signs?._ ?? null,
          group: gname,
        });
      }
    }
    const images = (d.Gallery ?? [])
      .map((g: any) => g?.Pic)
      .filter((x: unknown): x is string => typeof x === 'string')
      .map((url: string) => ({ type: 'IMAGE' as const, format: url.split('.').pop() ?? 'jpg', url, license: 'Icecat', licenseAllowsRepublish: false }));
    const docs = (d.Multimedia ?? [])
      .filter((m: any) => typeof m?.URL === 'string')
      .map((m: any) => ({
        type: /manual|kılavuz/i.test(m.Description ?? '') ? ('MANUAL' as const) : ('DATASHEET' as const),
        format: String(m.ContentType ?? 'pdf'),
        url: m.URL,
        license: 'Icecat',
        licenseAllowsRepublish: false,
      }));

    return [
      {
        externalRef: String(gi.IcecatId ?? gi.ProductID ?? ''),
        title: String(gi.Title ?? gi.ProductName ?? ''),
        brand: gi.Brand ?? null,
        model: gi.ProductName ?? null,
        manufacturerCode: gi.BrandPartCode ?? null,
        gtins: Array.isArray(gi.GTIN) ? gi.GTIN.map(String) : [],
        region: null,
        category: gi.Category?.Name?.Value ?? null,
        sourceUrl: gi.IcecatId ? `https://icecat.biz/p/${gi.IcecatId}` : null,
        facts,
        assets: [...images, ...docs],
      },
    ];
  },
};
