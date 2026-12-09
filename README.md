# PX Engine — Global Product Experience Platform

Çok kiracılı (multi-tenant) SaaS. E-ticaret mağazalarındaki markalı ürünleri tanır. Yalnızca erişim izni olan üretici ve lisanslı kaynaklardan doğrulanabilir veri toplar. Bu veriyle interaktif ürün deneyimleri üretir.

İlk gerçek test mağazası **UstaPazar.com (IdeaSoft)**. IdeaSoft bağlantısı **salt okunur** çalışır.

---

## Hızlı başlangıç

Gereksinimler: Node 22+, pnpm 10, PostgreSQL 16, Redis 7.

1. Bağımlılıkları kurun ve ortam dosyasını hazırlayın:

```bash
pnpm install
cp apps/api/.env.example apps/api/.env
```

2. `apps/api/.env` içinde iki değeri doldurun:
   - `PX_ENCRYPTION_KEY` → `openssl rand -base64 32`
   - `SESSION_SECRET` → `openssl rand -hex 32`
3. Veritabanını hazırlayın. Seed, planları oluşturur; fiyat alanları boş bırakılır.

```bash
pnpm db:migrate
pnpm db:seed
```

4. Üç ayrı terminalde servisleri başlatın:

```bash
pnpm dev:api      # http://localhost:4000
```

```bash
pnpm dev:worker   # BullMQ işçisi: senkronizasyon, keşif, zamanlayıcı
```

```bash
pnpm dev:web      # http://localhost:5173
```

Testleri çalıştırmak için:

```bash
pnpm --filter @px/api test
```

API testleri ayrı bir PostgreSQL veritabanı (`px_engine_test`) ve yerel bir IdeaSoft test sunucusu kullanır. Bu sunucu yalnızca testlerde çalışır.

### Ortam değişkenleri

| Değişken | Zorunlu | Açıklama |
|---|---|---|
| `DATABASE_URL`, `REDIS_URL` | ✔ | PostgreSQL / Redis |
| `APP_URL` | ✔ | Panel adresi (CORS, OAuth dönüşünden sonra yönlendirme) |
| `API_URL` | ✔ | API'nin dışarıdan erişilen adresi. IdeaSoft redirect URI bundan türetilir. |
| `PX_ENCRYPTION_KEY` | ✔ | Mağaza anahtarlarını şifreleyen AES-256-GCM anahtarı (32 bayt, base64) |
| `SESSION_SECRET` | ✔ | Oturum belirteçlerinin HMAC özeti |
| `ANTHROPIC_API_KEY` | – | AI Ürün Danışmanı. Yoksa modül "yapılandırılmadı" görünür. |
| `ICECAT_USERNAME`, `ICECAT_API_TOKEN` | – | Icecat kaynak adaptörü. Yoksa kaynak "yapılandırılmadı" görünür. |
| `IDEASOFT_*` | – | Uç nokta yolu, sayfa boyutu ve istek aralığı geçersiz kılmaları (`.env.example`) |

Gizli değerler yalnızca backend ortamında tutulur. Frontend koduna hiçbir anahtar girmez.

---

## UstaPazar.com (IdeaSoft) bağlantısı

1. Panelde **Entegrasyonlar › IdeaSoft › Mağaza ekle** adımını açın. Alan adı olarak `www.ustapazar.com` girin. Önce **Test** ortamı önerilir; test ve canlı kayıtlar ayrı anahtar ve ayrı ürün verisiyle tutulur.
2. IdeaSoft yönetim panelinde bir API uygulaması oluşturun:
   - Panelin gösterdiği dönüş adresini girin: `{API_URL}/integrations/ideasoft/callback`.
   - Yalnızca ürün, marka ve kategori **okuma** izinleri verin.
3. Client ID ve Client Secret'ı girip **Kaydet ve test et** düğmesine basın. Bilgiler zaten kayıtlıysa **Bağlantıyı test et** düğmesini kullanın. PX Engine mevcut erişim anahtarını kullanır ve gerektiğinde yeniler. Aynı API bilgilerini yeniden kaydetmek erişimi sıfırlamaz.
   - İlk bağlantıda veya erişim yenilenemediğinde IdeaSoft onay isteyebilir. Onaydan sonra test otomatik devam eder.
   - Mağaza, ürün listesine yapılan salt okunur istek başarılı olduğunda **Bağlı** görünür. Okuma izni eksikse IdeaSoft panelinde izni güncelleyip testi tekrar çalıştırın.
4. **İlk senkronizasyonu başlat** düğmesine basın. Senkronizasyon şöyle çalışır:
   - Ürünler sayfalanarak çekilir ve `(mağaza, IdeaSoft ürün ID)` ile tekilleştirilir.
   - Değişiklikler alan bazında kaydedilir.
   - Mağazadan kalkan ürünler silinmez, işaretlenir.
   - 24 saatte bir otomatik senkronizasyon yapılır.

> [IdeaSoft kimlik doğrulama rehberi](https://ideasoft.dev/tr/getting-started/authentication) onay için `/panel/auth`, anahtar alma ve yenileme için `/oauth/v2/token` yolunu belirtir. Eski bir kurulumda `IDEASOFT_AUTHORIZE_PATH` tanımlıysa kaldırın veya `/panel/auth` olarak güncelleyin.

### Güvenlik kuralları (uygulanan)

- **Salt okunur istemci:** GET dışındaki her istek `READ_ONLY_VIOLATION` ile engellenir. Yazma modu yalnızca TEST ortamında açılabilir ve bunun için firma sahibinin alan adını yazarak ayrıca onay vermesi gerekir. Canlı mağazada yazma modu reddedilir.
- **Anahtar saklama:** Anahtarlar AES-256-GCM ile şifrelenir. API yanıtlarında yalnızca maskeli Client ID döner. Loglarda redaksiyon ve hata metni temizleme uygulanır.
- **OAuth güvenliği:** `state` tek kullanımlıktır, 10 dakika geçerlidir ve oturumdaki kullanıcıya bağlıdır.
- **Ağ güvenliği:** Mağaza alan adı için SSRF koruması vardır; özel IP adresleri ve yönlendirmeler engellenir.
- **Hız sınırları:** İstekler arasında en az 500 ms beklenir. 429 yanıtında `Retry-After` başlığına uyulur. 401 yanıtında belirteç bir kez yenilenir.
- **Kiracı izolasyonu:** Her sorgu `organizationId` ile kapsamlanır. Fiyat ve stok global veritabanına aktarılmaz.
- **Uygulama güvenliği:** Argon2id şifreler, HttpOnly oturum çerezi, CSRF başlık kontrolü, hız sınırlama ve denetim kaydı.

---

## Railway'de yayınlama

Depo kökündeki `Dockerfile` ve `railway.json` ile tek servis olarak çalışır. Panel `/` adresinde, API `/api` adresinde sunulur. Her açılışta migration'lar ve plan tanımları otomatik uygulanır.

1. Railway'de **New Project → Deploy from GitHub repo → px-engine** seçin.
2. Aynı projeye **+ Create → Database → PostgreSQL** ekleyin.
3. Uygulama servisinin **Variables** sekmesine tek bir değişken girin: `DATABASE_URL=${{Postgres.DATABASE_URL}}`.
4. **Settings → Networking → Generate Domain** butonuna basın. Uygulamanın adresi otomatik olarak alan adından (`RAILWAY_PUBLIC_DOMAIN`) türetilir.

İsteğe bağlı değişkenler:

| Değişken | Ne zaman |
|---|---|
| `PX_ENCRYPTION_KEY` | IdeaSoft API bilgilerini kaydetmeden önce **gerekli**. Değeri `openssl rand -base64 32` ile üretin. Yoksa panel bu adımı kilitler; anahtar şifreli verinin yanında saklanmaz. |
| `REDIS_URL` | `${{Redis.REDIS_URL}}`. Kalıcı iş kuyruğu sağlar. Yoksa işler süreç içinde çalışır; yeniden başlatmada yarım kalan senkronizasyon "başarısız" işaretlenir. |
| `SESSION_SECRET` | Yoksa ilk açılışta üretilip veritabanında saklanır. |
| `ANTHROPIC_API_KEY`, `ICECAT_USERNAME` | AI danışman ve Icecat kaynağı için. |

IdeaSoft'a girilecek dönüş adresi: `https://<alan-adı>/api/integrations/ideasoft/callback`. Bu adres, panelde IdeaSoft sayfasında da gösterilir.

## Mimari

```
apps/api   Fastify 5 · Prisma 6 · PostgreSQL · Redis/BullMQ · zod
  src/modules/auth          kayıt, giriş, oturumlar, davet kabulü
  src/modules/org           firma, üyeler, roller (Owner/Admin/Editor/Analyst), denetim, bildirimler
  src/modules/stores        mağaza CRUD, şifreli kimlik bilgileri, OAuth, senkronizasyon çalıştırmaları
  src/modules/ideasoft      OAuth istemcisi, salt okunur API istemcisi, eşleyici, içe aktarıcı
  src/modules/catalog       ürün listesi/filtreler, ürün detayı, eşleştirme kuyruğu, eksik veri
  src/modules/discovery     GTIN analizi, marka/model tespiti, aday puanlama (otomatik seçim yok)
  src/modules/sources       kaynak adaptörleri (Icecat; üretici adaptörleri beklemede)
  src/modules/verification  4 seviyeli doğrulama, kaynak metadatası, çelişki tespiti
  src/modules/experiences   modül uygunluk motoru, deneyim düzenleyici, yayınlama, herkese açık uç nokta
  src/modules/advisor       kaynaklı AI danışman (Claude, alıntılarla; yetersiz bilgide cevap vermez)
  src/modules/dashboard     özet metrikleri, sistem sağlığı, analitik
  src/modules/plans         planlar (fiyatlar DB'de, sabit kodlanmamış), abonelik kullanımı
  src/jobs                  BullMQ kuyruğu, işçi, saatlik zamanlayıcı
apps/web   Vite · React 19 · React Router 7 · TanStack Query · Tailwind v4
```

## Aşama durumu

| Aşama | Kapsam | Durum |
|---|---|---|
| 1 | Çekirdek: auth, firmalar, roller, plan yapısı, panel iskeleti | ✅ Tamam |
| 2 | IdeaSoft: OAuth, salt okunur istemci, sayfalı senkron, tekilleştirme, değişiklik takibi | ✅ Tamam. Uç nokta yolları gerçek mağazada doğrulanmalı. |
| 3 | Keşif: kimlik analizi, aday eşleştirme, inceleme kuyruğu | ✅ Motor hazır. **Etkin veri kaynağı yok:** Icecat hesap bekliyor; Bosch, Makita, DeWalt, TCL, GS1 ve EPREL adaptörleri lisans/erişim izni bekliyor. |
| 4 | Doğrulama: 4 seviye, kaynak metadatası, çelişki | ✅ Altyapı hazır. Kaynak gelince dolacak. |
| 5 | Deneyimler: uygunluk motoru, düzenleyici, taslak/onay/yayın | ✅ Tamam. Modüller yalnızca doğrulanmış veriyle açılır. |
| 6 | 3D/AR, anatomi, uyumluluk, AI içerik | 🟡 Kurallar ve durum ekranları hazır. Dosya depolama ve model yükleme yok. |
| 7 | JS SDK, webhook, herkese açık API, ödeme, e-posta | ⏳ Başlanmadı. Ekranlarda "yapılandırılmadı" olarak açıkça gösterilir. |

**Bilinçli olarak yapılmayanlar:**
- Kullanım koşullarını ihlal eden kazıma (scraping).
- İzinsiz görsel veya model yayınlama.
- Sahte bağlantı, sahte senkronizasyon veya sahte istatistik.
- Dönüşüm takibi bağlanmadığı için dönüşüm oranı gösterilmez.
