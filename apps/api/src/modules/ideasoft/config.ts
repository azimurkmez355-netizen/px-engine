/**
 * IdeaSoft uç nokta yapılandırması.
 *
 * ÖNEMLİ: Bu yollar IdeaSoft'un OAuth2 + Admin API yapısına göre tanımlanmıştır ancak
 * geliştirme ortamından resmî dokümantasyona (apidoc.ideasoft.dev) erişilemediği için
 * gerçek mağaza bilgileri geldiğinde doğrulanmalıdır. Her biri ortam değişkeniyle
 * kod değişikliği olmadan geçersiz kılınabilir.
 */
export const ideasoftConfig = {
  authorizePath: process.env.IDEASOFT_AUTHORIZE_PATH ?? '/admin/user/auth',
  tokenPath: process.env.IDEASOFT_TOKEN_PATH ?? '/oauth/v2/token',
  apiBasePath: process.env.IDEASOFT_API_BASE_PATH ?? '/admin-api',
  productsPath: process.env.IDEASOFT_PRODUCTS_PATH ?? '/products',
  /** IdeaSoft liste uç noktalarında sayfa başı üst sınır */
  pageSize: Number(process.env.IDEASOFT_PAGE_SIZE ?? 100),
  /** İstekler arası asgari bekleme (ms) — API limitlerini aşmamak için muhafazakâr varsayılan */
  minRequestIntervalMs: Number(process.env.IDEASOFT_MIN_INTERVAL_MS ?? 500),
  maxRetries: 4,
  requestTimeoutMs: 30_000,
  /** Yalnızca testlerde: http:// ve yerel adreslere izin verir */
  allowInsecureHosts: process.env.IDEASOFT_ALLOW_INSECURE_HOSTS === '1',
  /** Uygulamanın talep ettiği izin kapsamı — ilk aşamada yalnızca okuma */
  requestedScopes: 'read-only (ürün, marka, kategori okuma)',
};

export const IDEASOFT_CALLBACK_PATH = '/integrations/ideasoft/callback';
