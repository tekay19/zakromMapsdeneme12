# Genel Mimari ve Teknik Ozet

Bu belge uygulamanin bugunku calisan yapisini kod tabanina gore ozetler.

## 1. Sistem Katmanlari

### Web uygulamasi

- Next.js App Router kullanir.
- Public sayfalar, auth ekranlari, dashboard, admin paneli ve tum API route'lari ayni uygulama icindedir.
- Production'da `next start -p 3001` ile calisir ve Nginx arkasinda yayinlanir.

### Worker uygulamasi

- `scripts/start-worker.ts` giris noktasi ile ayaga kalkar.
- Search, enrichment, export ve visual export worker'larini ayni proses icinde baslatir.
- Redis heartbeat yazar ve health kontrolleri bunu kullanir.

### Python scraper servisi

- `python-service/main.py` icinde FastAPI olarak calisir.
- Email/social extraction, place details fallback ve fallback search endpoint'lerini saglar.
- Normalde sadece `127.0.0.1:8000` uzerinde dinlenir.

### Veri katmani

- PostgreSQL kalici veri kaynagidir.
- Prisma ORM kullanilir.
- Redis queue, pub-sub, cache, idempotency, lock, progress ve transient export sonuclari icin kullanilir.

## 2. Baslica Is Akislari

### Search

1. Kullanici dashboard veya public API uzerinden arama baslatir.
2. Girdi normalize edilir, cache ve deep index katmanlari kontrol edilir.
3. Gerekiyorsa Google Places gateway ile yeni veri cekilir.
4. Sonuclar `Place`, `Lead`, `SearchHistory` ve `SearchReport` tablolarina yansitilir.
5. Uzun sureli akislar job tabanli izleme ve polling ile devam eder.

### Unlock ve enrichment

1. Kullanici secili lead'ler icin unlock ister.
2. Kredi dusulur, lock/yaris kosullari engellenir.
3. `enrichment-jobs` kuyruguna is yazilir.
4. Worker website, maps detail fallback veya fallback search ile veri toplamaya calisir.
5. Redis pub-sub ile UI tarafina anlik progress ve place update event'i gonderilir.
6. Basarisiz hedeflerde refund kurallari devreye girebilir.

### Export

1. Kullanici structured export veya visual export baslatir.
2. Plan ve kredi haklari kontrol edilir.
3. Worker ilgili kuyruga job ekler.
4. Sonuc Redis uzerinden gecici olarak tutulur ve `/api/exports/*` veya `/api/visual-exports/*` ile indirilir.

### Billing

1. Checkout/topup route'lari Stripe session olusturabilir.
2. Stripe webhook route'u event'i dogrular, persist eder ve isler.
3. `PaymentRecord`, `RefundRequest`, `RefundRecord` ve `StripeWebhookEvent` tablolarinda finansal iz birakilir.

## 3. Uygulama Alanlari

- `src/app/page.tsx`: landing
- `src/app/auth/*`: signin, signup, forgot, reset, verify email
- `src/app/dashboard/*`: arama, lead yonetimi, analytics, settings
- `src/app/admin/*`: super admin paneli
- `src/app/api/*`: internal API
- `src/app/api/v1/*`: public API
- `src/app/api/webhooks/*`: Stripe webhook
- `src/app/api/jobs/*` ve `src/app/api/stream-search/*`: async job izleme

## 4. Teknoloji ve Runtime Kararlari

- Next.js 16.1.x
- React 19.2.x
- Prisma 6.2.x
- NextAuth v5 beta
- BullMQ 5.x
- Redis 7+
- FastAPI + aiohttp + BeautifulSoup
- Gerektiginde Playwright ve OCR destekli scraper asamalari

## 5. Kritik Kod Dosyalari

- `src/auth.ts`
- `src/auth.config.ts`
- `src/app/actions/search-places.ts`
- `src/lib/gateway/google-places.ts`
- `src/lib/queue/*`
- `src/lib/worker/*`
- `src/lib/scraper/providers/python-scraper.ts`
- `prisma/schema.prisma`
- `python-service/main.py`
- `ecosystem.config.js`

## 6. Guncel Mimari Notlari

- Sosyal login aktif degil; `providers: []`.
- Worker tek proses olsa da icinde birden fazla queue consumer barindirir.
- Search tarafi sadece "liste dondur" degil; cache, credit metering, audit, async job ve report snapshot akisini birlikte yurutur.
- Stripe mock modu UI seviyesinde desteklenir; backend tarafinda canli Stripe webhook isleyicisi de mevcuttur.
- Admin paneli sadece kullanici yonetimi degil; queues, cache, refunds, backups, flags ve webhook replay gibi operasyonel alanlari da kapsar.
