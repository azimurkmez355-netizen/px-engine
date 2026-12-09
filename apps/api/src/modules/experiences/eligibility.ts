import type { Asset, CompatibilityRelation, Fact } from '@prisma/client';

export type ModuleKey =
  | 'gallery_360' | 'model_3d' | 'anatomy' | 'tech_lab' | 'box_contents' | 'use_cases'
  | 'compare' | 'compatibility' | 'manual' | 'documents' | 'advisor' | 'ar';

export const MODULES: Array<{ key: ModuleKey; name: string; planFeature?: string }> = [
  { key: 'tech_lab', name: 'Teknik Laboratuvar', planFeature: 'tech_lab' },
  { key: 'box_contents', name: 'Kutu İçeriği' },
  { key: 'documents', name: 'Teknik Belgeler' },
  { key: 'manual', name: 'Kullanım Kılavuzu' },
  { key: 'use_cases', name: 'Kullanım Alanları' },
  { key: 'compatibility', name: 'Uyumluluk Merkezi' },
  { key: 'compare', name: 'Ürün Karşılaştırma', planFeature: 'compare' },
  { key: 'advisor', name: 'AI Ürün Danışmanı', planFeature: 'advisor' },
  { key: 'gallery_360', name: '360° Görüntüleme' },
  { key: 'model_3d', name: '3D Görüntüleme', planFeature: 'model_3d' },
  { key: 'anatomy', name: 'Dijital Ürün Anatomisi', planFeature: 'model_3d' },
  { key: 'ar', name: 'AR Ürün Yerleştirme', planFeature: 'ar' },
];

export interface ModuleEligibility {
  key: ModuleKey;
  name: string;
  status: 'available' | 'missing_data' | 'plan_locked' | 'not_configured';
  reason: string;
}

const VERIFIED = new Set(['MANUFACTURER_OFFICIAL', 'TRUSTED_PROVIDER']);

export interface EligibilityInput {
  matched: boolean;
  facts: Fact[];
  assets: Asset[];
  compat: CompatibilityRelation[];
  sameCategoryPeers: number;
  planFeatures: string[];
  aiConfigured: boolean;
}

/**
 * Modüller yalnızca doğrulanmış veri varsa etkinleşir. Her modül için neden kapalı
 * olduğu açıklanır; eksik veri uydurulmaz.
 */
export function computeEligibility(i: EligibilityInput): ModuleEligibility[] {
  const vf = i.facts.filter((f) => VERIFIED.has(f.verificationLevel) && f.conflictStatus !== 'CONFLICT');
  const conflicts = i.facts.filter((f) => f.conflictStatus === 'CONFLICT').length;
  const has = (k: string) => vf.some((f) => f.key === k);
  const asset = (types: string[], opts: { republish?: boolean; official?: boolean; exact?: boolean } = {}) =>
    i.assets.some(
      (a) =>
        types.includes(a.type) &&
        (!opts.republish || a.licenseAllowsRepublish) &&
        (!opts.official || a.verificationLevel === 'MANUFACTURER_OFFICIAL') &&
        (!opts.exact || !a.isApproximate),
    );

  const rules: Record<ModuleKey, () => [boolean, string]> = {
    tech_lab: () => [vf.length >= 3, vf.length >= 3 ? `${vf.length} doğrulanmış teknik bilgi` : `En az 3 doğrulanmış teknik bilgi gerekli (mevcut: ${vf.length}${conflicts ? `, ${conflicts} çelişkili` : ''})`],
    box_contents: () => [has('box_contents'), has('box_contents') ? 'Kutu içeriği doğrulanmış kaynaktan' : 'Doğrulanmış kutu içeriği bilgisi yok — uydurulmaz'],
    documents: () => [asset(['DATASHEET', 'MANUAL', 'DRAWING']), asset(['DATASHEET', 'MANUAL', 'DRAWING']) ? 'Kaynaklı teknik belge mevcut' : 'Kaynaklı teknik belge bulunamadı'],
    manual: () => [asset(['MANUAL']), asset(['MANUAL']) ? 'Kullanım kılavuzu mevcut' : 'Kullanım kılavuzu kaynağı bulunamadı'],
    use_cases: () => [has('applications'), has('applications') ? 'Üretici kullanım alanları mevcut' : 'Doğrulanmış kullanım alanı bilgisi yok'],
    compatibility: () => [i.compat.some((c) => VERIFIED.has(c.verificationLevel)), i.compat.length ? 'Kaynaklı uyumluluk ilişkisi mevcut' : 'Kaynaklı uyumluluk ilişkisi yok — tahmin edilmez'],
    compare: () => [vf.length >= 3 && i.sameCategoryPeers > 0, i.sameCategoryPeers > 0 ? 'Aynı kategoride karşılaştırılabilir ürün var' : 'Aynı kategoride doğrulanmış verisi olan başka ürün yok'],
    advisor: () => [vf.length >= 3, vf.length >= 3 ? 'Kaynaklı bilgi tabanı yeterli' : 'Danışmanın dayanacağı doğrulanmış bilgi yetersiz'],
    gallery_360: () => [i.assets.filter((a) => a.type === 'IMAGE' && a.format === '360-frame' && a.licenseAllowsRepublish).length >= 24, '360° kare seti (≥24 lisanslı kare) gerekli'],
    model_3d: () => [asset(['MODEL_3D'], { republish: true }), asset(['MODEL_3D'], { republish: true }) ? 'Lisanslı 3D model mevcut' : 'Yayın lisansı olan 3D model yok'],
    anatomy: () => [asset(['EXPLODED_VIEW', 'CAD', 'DRAWING'], { official: true }), 'Üretici teknik çizimi / patlatılmış görünüm gerekli — iç mekanizma hayal edilmez'],
    ar: () => {
      const ok = asset(['MODEL_3D'], { republish: true, exact: true }) && has('dimensions');
      return [ok, ok ? 'Gerçek ölçülü 3D model ve doğrulanmış ölçüler mevcut' : 'Yaklaşık olmayan 3D model ve doğrulanmış ölçüler gerekli'];
    },
  };

  return MODULES.map((m) => {
    if (!i.matched) {
      return { key: m.key, name: m.name, status: 'missing_data', reason: 'Ürün henüz global bir kayıtla eşleştirilmedi' };
    }
    if (m.planFeature && !i.planFeatures.includes(m.planFeature)) {
      return { key: m.key, name: m.name, status: 'plan_locked', reason: 'Mevcut abonelik planında yok' };
    }
    if (m.key === 'advisor' && !i.aiConfigured) {
      return { key: m.key, name: m.name, status: 'not_configured', reason: 'AI servisi yapılandırılmadı (ANTHROPIC_API_KEY)' };
    }
    const [ok, reason] = rules[m.key]();
    return { key: m.key, name: m.name, status: ok ? 'available' : 'missing_data', reason };
  });
}
