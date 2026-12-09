import type { SourceKind, VerificationLevel } from '@prisma/client';

export interface SourceQuery {
  brand: string | null;
  model: string | null;
  gtin: string | null;
  orderNumber: string | null;
  locale: string;
}

export interface SourceFact {
  key: string;
  label: string;
  value: string;
  unit?: string | null;
  group?: string | null;
}

export interface SourceAssetRef {
  type: 'IMAGE' | 'MODEL_3D' | 'MANUAL' | 'DRAWING' | 'EXPLODED_VIEW' | 'CAD' | 'DATASHEET' | 'VIDEO';
  format: string;
  url: string;
  license: string;
  licenseAllowsRepublish: boolean;
}

export interface SourceCandidate {
  externalRef: string;
  title: string;
  brand: string | null;
  model: string | null;
  manufacturerCode: string | null;
  gtins: string[];
  region: string | null;
  category: string | null;
  sourceUrl: string | null;
  facts: SourceFact[];
  assets: SourceAssetRef[];
}

/** Her veri sağlayıcısı bu arayüzü uygulayan ayrı bir adapter'dır. */
export interface SourceAdapter {
  key: string;
  name: string;
  kind: SourceKind;
  connectionMethod: string;
  usagePermission: string;
  licenseNotes: string;
  dataFields: string[];
  brands: string[];
  verificationLevel: VerificationLevel;
  /** Gerekli kimlik bilgileri/anlaşma mevcut mu? Yoksa adapter asla çağrılmaz. */
  isConfigured(): boolean;
  /** Yapılandırma için neyin gerektiğinin açıklaması */
  requirement: string;
  search(q: SourceQuery): Promise<SourceCandidate[]>;
}
