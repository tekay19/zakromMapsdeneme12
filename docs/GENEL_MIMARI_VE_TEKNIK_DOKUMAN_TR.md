# Genel Mimari ve Teknik Ozet

Bu belge Zakrom'un bugunku calisan mimarisini anlatir. Eski crawl tabanli yaklasimlar veya Google OAuth akisi bu dokumanin kapsaminda degildir.

## 1. Sistem Katmanlari

### Web katmani

- Next.js App Router tabanlidir.
- UI, dashboard, auth sayfalari, Super Admin Paneli ve internal/public API route'lari ayni uygulama icindedir.
- Web prosesi production'da `127.0.0.1:3001` uzerinde calisir ve sadece Nginx tarafindan disariya acilir.

### Worker katmani

- BullMQ worker ayri process olarak calisir.
- Search, enrichment, export ve visual export islerini arka planda yurutur.
- Redis heartbeat yazar; worker sagligi oradan izlenebilir.

### Python scraper katmani

- FastAPI uygulamasidir.
- E-posta extraction icin aktif endpoint `/extract` tir.
- Ayni servis `/scan`, `/place-details` ve `/fallback-search` endpoint'lerini de saglar.
- Production'da sadece `127.0.0.1:8000` uzerinde dinler.

### Veri katmani

- PostgreSQL birincil veri kaynagidir.
- Prisma ORM kullanilir.
- Redis cache, queue, lock, progress ve pub-sub icin kullanilir.

## 2. Ana Veri Akislari

### Arama akisi

1. Kullanici dashboard veya API uzerinden arama baslatir.
2. Arama once cache katmanlarinda kontrol edilir.
3. Cache miss ise Google Places tabanli toplama yapilir.
4. Sonuclar `Place`, `Lead`, `SearchHistory`, `SearchReport` gibi tablolara yansir.
5. Uzun sureli aramalarda job / progress mekanizmasi kullanilir.

### Enrichment akisi

1. Kullanici lead'leri secip unlock ister.
2. Kredi dusumu yapilir.
3. `enrichment-jobs` kuyruguna is atilir.
4. Worker, website veya fallback verileri uzerinden scraper cagirir.
5. E-posta / sosyal veriler `Place` kaydina yazilir.
6. Basarisiz hedeflerde refund mantigi devreye girebilir.

### Export akisi

1. Kullanici CSV / XLSX / JSON export baslatir.
2. Worker, secili lead'leri toplar.
3. Gerekirse unlocked kayitlarda best-effort enrichment dener.
4. Dosya ciktisi Redis / job status uzerinden takip edilir.

## 3. Production Kararlari

- Auth modeli credentials-only.
- Google OAuth devre disi.
- Stripe mock mode aktif.
- Python provider tek aktif scraper provider.
- Web, DB, Redis ve Python servisleri ayni VPS uzerinde ama localhost'a baglidir.
- Sadece Nginx `:80` dis dunyaya aciktir.

## 4. Kritik Dosyalar

- `src/app` : sayfalar ve route'lar
- `src/auth.ts` : NextAuth ana kurulumu
- `src/auth.config.ts` : provider ve trust host ayarlari
- `src/lib/prisma.ts` : Prisma client giris noktasi
- `src/lib/scraper/provider-factory.ts` : aktif scraper provider secimi
- `src/lib/scraper/providers/python-scraper.ts` : Node -> Python bridge
- `src/lib/worker/*` : worker implementasyonlari
- `prisma/schema.prisma` : veri modeli
- `python-service/main.py` : Python servis
- `ecosystem.config.js` : PM2 runtime tanimi

## 5. Dikkat Edilmesi Gerekenler

- `User` tablosuna yeni kolon eklendiginde migration atlamamak gerekir.
- Signup ve auth akislari schema ile cok siki baglidir.
- Python extraction tarafinda `crawl` yerine `extract` endpoint'i referans alinmalidir.
- Public API tarafinda idempotency ve API scope politikasi korunmalidir.

## 6. Onerilen Okuma Sirasi

1. `01_WEB_API_DOC_TR.md`
2. `02_DATABASE_SCHEMA_DOC_TR.md`
3. `03_WORKER_QUEUE_DOC_TR.md`
4. `05_SCRAPER_DOC_TR.md`
5. `07_OPERATION_RUNBOOK_DOC_TR.md`
