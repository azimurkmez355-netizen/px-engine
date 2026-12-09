type Tone = 'neutral' | 'accent' | 'ok' | 'warn' | 'bad';

export const STORE_STATUS: Record<string, { label: string; tone: Tone }> = {
  PENDING_CREDENTIALS: { label: 'API bilgisi bekleniyor', tone: 'neutral' },
  AWAITING_AUTHORIZATION: { label: 'Bağlantı testi bekleniyor', tone: 'warn' },
  CONNECTED: { label: 'Bağlı', tone: 'ok' },
  ERROR: { label: 'Hata', tone: 'bad' },
  DISCONNECTED: { label: 'Bağlantı kesildi', tone: 'neutral' },
};

export const RUN_STATUS: Record<string, { label: string; tone: Tone }> = {
  QUEUED: { label: 'Sırada', tone: 'neutral' },
  RUNNING: { label: 'Çalışıyor', tone: 'accent' },
  SUCCEEDED: { label: 'Tamamlandı', tone: 'ok' },
  PARTIAL: { label: 'Kısmen', tone: 'warn' },
  FAILED: { label: 'Başarısız', tone: 'bad' },
  CANCELED: { label: 'İptal', tone: 'neutral' },
};

export const STAGE: Record<string, { label: string; tone: Tone }> = {
  IMPORTED: { label: 'İçe aktarıldı', tone: 'neutral' },
  IDENTIFIED: { label: 'Kimlik tespit edildi', tone: 'accent' },
  MATCH_REVIEW: { label: 'Eşleşme onayı', tone: 'warn' },
  MATCHED: { label: 'Eşleşti', tone: 'ok' },
  NO_MATCH: { label: 'Eşleşme yok', tone: 'neutral' },
  VERIFIED: { label: 'Doğrulandı', tone: 'ok' },
  EXPERIENCE_DRAFT: { label: 'Deneyim taslağı', tone: 'accent' },
  PUBLISHED: { label: 'Yayında', tone: 'ok' },
};

export const MATCH: Record<string, { label: string; tone: Tone }> = {
  NOT_STARTED: { label: 'Başlatılmadı', tone: 'neutral' },
  NO_SOURCE_AVAILABLE: { label: 'Etkin kaynak yok', tone: 'warn' },
  CANDIDATES_FOUND: { label: 'Aday bulundu', tone: 'accent' },
  MATCHED: { label: 'Eşleşti', tone: 'ok' },
  NO_MATCH: { label: 'Eşleşme yok', tone: 'neutral' },
};

export const LEVEL: Record<string, { label: string; short: string; tone: Tone }> = {
  MANUFACTURER_OFFICIAL: { label: 'Üreticinin resmî kaynağı', short: 'Resmî', tone: 'ok' },
  TRUSTED_PROVIDER: { label: 'Güvenilir veri sağlayıcısı', short: 'Sağlayıcı', tone: 'accent' },
  AI_INFERRED: { label: 'AI tahmini', short: 'Tahmin', tone: 'warn' },
  UNVERIFIED: { label: 'Doğrulanamadı', short: 'Bilinmiyor', tone: 'neutral' },
};

export const ROLE: Record<string, string> = { OWNER: 'Sahip', ADMIN: 'Yönetici', EDITOR: 'Editör', ANALYST: 'Analist' };

export const SOURCE_STATUS: Record<string, { label: string; tone: Tone }> = {
  NOT_CONFIGURED: { label: 'Yapılandırılmadı', tone: 'neutral' },
  ACTIVE: { label: 'Etkin', tone: 'ok' },
  ERROR: { label: 'Hata', tone: 'bad' },
  DISABLED: { label: 'Devre dışı', tone: 'neutral' },
};

export const ELIG: Record<string, { label: string; tone: Tone }> = {
  available: { label: 'Kullanılabilir', tone: 'ok' },
  missing_data: { label: 'Veri eksik', tone: 'neutral' },
  plan_locked: { label: 'Plan dışı', tone: 'warn' },
  not_configured: { label: 'Yapılandırılmadı', tone: 'warn' },
};

export const EXP_STATUS: Record<string, { label: string; tone: Tone }> = {
  DRAFT: { label: 'Taslak', tone: 'neutral' },
  IN_REVIEW: { label: 'İncelemede', tone: 'warn' },
  APPROVED: { label: 'Onaylandı', tone: 'accent' },
  PUBLISHED: { label: 'Yayında', tone: 'ok' },
};

export const IDEASOFT_RESULT: Record<string, string> = {
  MISSING_STATE: 'Yetkilendirme dönüşünde güvenlik parametresi eksik.',
  INVALID_STATE: 'Yetkilendirme bağlantısının süresi dolmuş veya daha önce kullanılmış. Yeniden deneyin.',
  SESSION_MISMATCH: 'Yetkilendirmeyi başlatan kullanıcı ile oturum açan kullanıcı farklı.',
  AUTHORIZATION_DENIED: 'Mağaza yetkilendirmesi reddedildi veya iptal edildi.',
  TOKEN_EXCHANGE_FAILED: 'Yetkilendirme kodu erişim anahtarına dönüştürülemedi. Client ID / Secret ve dönüş adresini kontrol edin.',
  PERMISSION_DENIED: 'Bağlantı kuruldu ancak API uygulamasının ürün okuma izni yok.',
  NETWORK_ERROR: 'Mağaza adresine ulaşılamadı.',
  ENDPOINT_NOT_FOUND: 'IdeaSoft API uç noktası bulunamadı.',
};
