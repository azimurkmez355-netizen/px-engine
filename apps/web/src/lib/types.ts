export type Role = 'OWNER' | 'ADMIN' | 'EDITOR' | 'ANALYST';
export interface Org { id: string; name: string; slug: string; role: Role }
export interface Me {
  user: { id: string; email: string; name: string };
  organizations: Org[];
  activeOrganization: Org | null;
}
export type StoreStatus = 'PENDING_CREDENTIALS' | 'AWAITING_AUTHORIZATION' | 'CONNECTED' | 'ERROR' | 'DISCONNECTED';
export interface SyncRun {
  id: string; storeId: string; kind: string; status: 'QUEUED' | 'RUNNING' | 'SUCCEEDED' | 'PARTIAL' | 'FAILED' | 'CANCELED';
  queuedAt: string; startedAt: string | null; finishedAt: string | null; pagesFetched: number; totalReported: number | null;
  created: number; updated: number; unchanged: number; failed: number; markedMissing: number; errorCode: string | null; errorMessage: string | null;
  store?: { name: string; environment: 'TEST' | 'LIVE' };
  errors?: Array<{ id: string; externalId: string | null; message: string }>;
}
export interface Store {
  id: string; name: string; platform: 'IDEASOFT'; domain: string; apiHost: string | null; environment: 'TEST' | 'LIVE'; status: StoreStatus;
  accessMode: 'READ_ONLY' | 'READ_WRITE'; writeApprovedAt: string | null; grantedScopes: string | null;
  lastSyncAt: string | null; lastErrorCode: string | null; lastErrorMessage: string | null; lastErrorAt: string | null; createdAt: string;
  productCount: number;
  credentials: { hasClientCredentials: boolean; clientIdMasked: string | null; hasAccessToken: boolean; hasRefreshToken: boolean; accessTokenExpiresAt: string | null };
  lastRun: SyncRun | null;
}
export interface ProductRow {
  id: string; externalId: string; parentExternalId: string | null; name: string; sku: string | null; barcode: string | null;
  brandName: string | null; detectedBrand: string | null; detectedModel: string | null; gtinValid: boolean | null; gtinType: string | null;
  categoryPath: string[]; images: Array<{ url: string | null }>; pipelineStage: string; matchStatus: string; externalStatus: string | null;
  missingAtSourceAt: string | null; updatedAt: string; externalUpdatedAt: string | null; storeId: string;
  store: { name: string; environment: 'TEST' | 'LIVE' }; experience: { status: string } | null;
}
export interface Paged<T> { total: number; page: number; pageSize: number; items: T[] }
export interface Eligibility { key: string; name: string; status: 'available' | 'missing_data' | 'plan_locked' | 'not_configured'; reason: string }
export interface Fact {
  id: string; key: string; label: string; value: string; unit: string | null; verificationLevel: string; sourceName: string;
  sourceType: string; sourceUrl: string | null; checkedAt: string; conflictStatus: string; variantId: string | null;
}
