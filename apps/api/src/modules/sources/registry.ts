import { prisma } from '../../lib/prisma.js';
import { icecatAdapter } from './icecat.js';
import type { SourceAdapter } from './types.js';

/**
 * Henüz entegrasyonu olmayan kaynaklar için adapter. Asla veri döndürmez; panelde
 * neyin gerektiğini açıkça göstermek için kayıtlıdır.
 */
function pendingAdapter(def: Omit<SourceAdapter, 'isConfigured' | 'search' | 'verificationLevel'> & { verificationLevel?: SourceAdapter['verificationLevel'] }): SourceAdapter {
  return {
    verificationLevel: 'MANUFACTURER_OFFICIAL',
    ...def,
    isConfigured: () => false,
    async search() {
      return [];
    },
  };
}

export const ADAPTERS: SourceAdapter[] = [
  icecatAdapter,
  pendingAdapter({
    key: 'gs1-verified',
    name: 'GS1 — Verified by GS1',
    kind: 'GS1',
    connectionMethod: 'GS1 Verified by GS1 API (lisans anahtarı ile)',
    usagePermission: 'GS1 üyeliği / API lisansı gerektirir. Yalnızca GTIN sahibi şirket ve temel ürün özniteliklerini doğrular.',
    licenseNotes: 'Veri GS1 lisans koşullarına tabidir.',
    dataFields: ['GTIN', 'marka', 'ürün açıklaması', 'GTIN sahibi şirket', 'hedef pazar'],
    brands: [],
    requirement: 'GS1 Türkiye / GS1 Global üzerinden API lisansı alınmalı.',
    verificationLevel: 'TRUSTED_PROVIDER',
  }),
  pendingAdapter({
    key: 'mfr-bosch',
    name: 'Bosch (resmî)',
    kind: 'MANUFACTURER_SITE',
    connectionMethod: 'Üretici veri beslemesi / bayi portalı',
    usagePermission: 'Otomatik site taraması kullanım koşullarına aykırı olabilir; resmî bayi/partner veri beslemesi gereklidir.',
    licenseNotes: 'Görsel ve doküman kullanımı üretici izni gerektirir.',
    dataFields: ['teknik özellikler', 'kutu içeriği', 'sipariş numarası', 'kılavuz', 'görseller'],
    brands: ['Bosch'],
    requirement: 'Bosch Power Tools partner/bayi veri erişimi sağlanmalı.',
  }),
  pendingAdapter({
    key: 'mfr-makita',
    name: 'Makita (resmî)',
    kind: 'MANUFACTURER_SITE',
    connectionMethod: 'Üretici veri beslemesi / bayi portalı',
    usagePermission: 'Resmî distribütör veri paylaşımı gereklidir.',
    licenseNotes: 'Görsel ve doküman kullanımı üretici izni gerektirir.',
    dataFields: ['teknik özellikler', 'kutu içeriği', 'kılavuz', 'yedek parça şemaları'],
    brands: ['Makita'],
    requirement: 'Makita Türkiye distribütör veri erişimi sağlanmalı.',
  }),
  pendingAdapter({
    key: 'mfr-dewalt',
    name: 'DeWalt (resmî)',
    kind: 'MANUFACTURER_SITE',
    connectionMethod: 'Üretici veri beslemesi (Stanley Black & Decker)',
    usagePermission: 'Resmî distribütör veri paylaşımı gereklidir.',
    licenseNotes: 'Görsel ve doküman kullanımı üretici izni gerektirir.',
    dataFields: ['teknik özellikler', 'kutu içeriği', 'kılavuz'],
    brands: ['DeWalt'],
    requirement: 'Stanley Black & Decker veri erişimi sağlanmalı.',
  }),
  pendingAdapter({
    key: 'mfr-tcl',
    name: 'TCL (resmî)',
    kind: 'MANUFACTURER_SITE',
    connectionMethod: 'Üretici veri beslemesi',
    usagePermission: 'Resmî distribütör veri paylaşımı gereklidir.',
    licenseNotes: 'Görsel ve doküman kullanımı üretici izni gerektirir.',
    dataFields: ['ekran', 'panel', 'bağlantılar', 'enerji etiketi', 'kılavuz'],
    brands: ['TCL'],
    requirement: 'TCL Türkiye veri erişimi sağlanmalı.',
  }),
  pendingAdapter({
    key: 'eprel',
    name: 'EPREL (AB Enerji Etiketi Veritabanı)',
    kind: 'DOCUMENT_SOURCE',
    connectionMethod: 'EPREL kamu API (API anahtarı ile)',
    usagePermission: 'Kamu verisi; API anahtarı başvurusu gerektirir.',
    licenseNotes: 'Enerji etiketi ve ürün bilgi föyü.',
    dataFields: ['enerji sınıfı', 'tüketim', 'ses seviyesi', 'ürün bilgi föyü'],
    brands: [],
    requirement: 'EPREL API anahtarı alınmalı.',
    verificationLevel: 'TRUSTED_PROVIDER',
  }),
];

export function getAdapter(key: string) {
  return ADAPTERS.find((a) => a.key === key);
}

export function activeAdapters() {
  return ADAPTERS.filter((a) => a.isConfigured());
}

/** Adapter tanımlarını DataSource tablosuyla eşitler (uygulama açılışında). */
export async function syncSourceRegistry() {
  for (const a of ADAPTERS) {
    const data = {
      name: a.name,
      kind: a.kind,
      connectionMethod: a.connectionMethod,
      usagePermission: a.usagePermission,
      licenseNotes: a.licenseNotes,
      dataFields: a.dataFields,
      brands: a.brands,
    };
    const existing = await prisma.dataSource.findUnique({ where: { key: a.key } });
    const accessStatus = a.isConfigured() ? (existing?.accessStatus === 'ERROR' ? 'ERROR' : 'ACTIVE') : 'NOT_CONFIGURED';
    await prisma.dataSource.upsert({
      where: { key: a.key },
      create: { key: a.key, ...data, accessStatus },
      update: { ...data, accessStatus },
    });
  }
}
