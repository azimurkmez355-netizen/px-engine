import { scrubSecrets } from '../../lib/logger.js';

export type IdeasoftErrorCode =
  | 'AUTH_INVALID'
  | 'AUTH_EXPIRED'
  | 'PERMISSION_DENIED'
  | 'ENDPOINT_NOT_FOUND'
  | 'RATE_LIMITED'
  | 'UPSTREAM_ERROR'
  | 'NETWORK_ERROR'
  | 'INVALID_RESPONSE'
  | 'READ_ONLY_VIOLATION'
  | 'NOT_CONNECTED'
  | 'TOKEN_EXCHANGE_FAILED';

/** Kullanıcıya gösterilecek, gizli bilgi içermeyen açıklamalar. */
export const IDEASOFT_ERROR_HELP: Record<IdeasoftErrorCode, string> = {
  AUTH_INVALID: 'IdeaSoft erişim anahtarı reddedildi. Mağazayı yeniden yetkilendirin.',
  AUTH_EXPIRED: 'Yetkilendirme süresi doldu ve yenilenemedi. Mağazayı yeniden yetkilendirin.',
  PERMISSION_DENIED:
    'IdeaSoft API uygulamasında gerekli okuma izni yok. IdeaSoft panelinde API uygulamasına ürün/marka/kategori okuma izinlerini verin.',
  ENDPOINT_NOT_FOUND: 'IdeaSoft API uç noktası bulunamadı. Mağaza adresini ve API sürümünü kontrol edin.',
  RATE_LIMITED: 'IdeaSoft API istek limiti aşıldı. İşlem otomatik olarak yavaşlatılarak tekrar denenecek.',
  UPSTREAM_ERROR: 'IdeaSoft API geçici bir hata döndürdü.',
  NETWORK_ERROR: 'Mağaza adresine ulaşılamadı. Alan adını ve ağ erişimini kontrol edin.',
  INVALID_RESPONSE: 'IdeaSoft API beklenmeyen biçimde yanıt verdi.',
  READ_ONLY_VIOLATION: 'Bu mağaza salt okunur modda. Mağaza verisini değiştiren işlemler engellendi.',
  NOT_CONNECTED: 'Mağaza henüz yetkilendirilmedi.',
  TOKEN_EXCHANGE_FAILED: 'Yetkilendirme kodu erişim anahtarına dönüştürülemedi. Client ID / Secret ve dönüş adresini kontrol edin.',
};

export class IdeasoftError extends Error {
  constructor(
    public code: IdeasoftErrorCode,
    detail?: string,
    public httpStatus?: number,
    public retryAfterMs?: number,
  ) {
    super(detail ? `${IDEASOFT_ERROR_HELP[code]} (${scrubSecrets(detail)})` : IDEASOFT_ERROR_HELP[code]);
  }
  get retryable() {
    return this.code === 'RATE_LIMITED' || this.code === 'UPSTREAM_ERROR' || this.code === 'NETWORK_ERROR';
  }
}
