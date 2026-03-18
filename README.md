# ZAKROM

Zakrom; sehir + anahtar kelime bazli isletme arayan, bulunan kayitlari lead listesine donusturen, e-posta ve sosyal profil gibi bilgileri Python tabanli bir enrichment servisi ile zenginlestiren bir B2B lead toplama uygulamasidir.

## Guncel Mimari

- Web uygulamasi: Next.js 16 + React 19 + TypeScript
- Arka plan isleri: BullMQ worker process
- Scraper servisi: FastAPI + aiohttp + BeautifulSoup
- Veritabani: PostgreSQL + Prisma
- Cache / queue / pub-sub: Redis
- Public giris: Nginx
- Kimlik dogrulama: NextAuth v5, credentials-only
- Odeme modu: Stripe mock mode aktif, canli checkout zorunlu degil

Canli topoloji:

```text
Internet
  -> Nginx :80
  -> Next.js web :3001 (localhost)
  -> BullMQ worker
  -> Python scraper :8000 (localhost)
  -> PostgreSQL :5432 (localhost)
  -> Redis :6379 (localhost)
```

## Su Anki Urun Kararlari

- Google OAuth kapali. Faz-1 giris modeli credentials + email tabanli akislar.
- `trustHost: true` aktif, cunku uygulama su an IP tabanli HTTP ortaminda calisiyor.
- Python provider tek aktif scraper provider. Legacy crawl akisi kullanilmiyor.
- Stripe mock mod aktif. Gercek webhook/checkout olmadan urun akisi test edilebilir.
- Public API acik, ancak Business plan ve API key gerektirir.

## Ana Ozellikler

- Dashboard uzerinden arama
- Search cache ve arama gecmisi
- Lead listesi ve unlock akisi
- Email enrichment
- Export ve visual export
- Admin paneli
- API key yonetimi
- Audit log ve temel guvenlik katmanlari

## Hizli Gelistirme Kurulumu

### Gereksinimler

- Node.js 20+
- PostgreSQL 15+
- Redis 7+
- Python 3.10+

### Kurulum

```bash
npm install
npx prisma generate
npx prisma migrate dev

cd python-service
python -m venv .venv
.venv/bin/pip install -r requirements.txt
cd ..

npm run dev
npm run dev:worker
```

Windows'ta tek komutla tum yerel stack'i ayağa kaldirmak icin:

```bash
npm run dev:stack
```

Yardimci komutlar:

```bash
npm run dev:stack:status
npm run dev:stack:restart
npm run dev:stack:stop
```

Local `3proxy` ile proxy testi icin:

```bash
LOCAL_PROXY_ENABLED=true
THREEPROXY_BIN=C:\path\to\3proxy.exe
OUTBOUND_PROXY_URL=http://127.0.0.1:3128
PLAYWRIGHT_PROXY_ENABLED=true
EXTRACT_HTTP_RESOLVER=threaded
EXTRACT_HTTP_FORCE_IPV4=true
EXTRACT_MAX_CONCURRENT_REQUESTS=24
EXTRACT_PER_HOST_MAX_CONCURRENT_REQUESTS=3
EXTRACT_QUEUE_WAIT_TIMEOUT_MS=4000
EXTRACT_LOCAL_RESULT_CACHE_TTL_SEC=300
CRAWL_STAGE2_ENABLED=true
CRAWL_STAGE2_MAX_CONCURRENCY=2
CRAWL_STAGE2_RENDER_WAIT_MS=1200
CRAWL_OCR_ENABLED=true
CRAWL_OCR_MAX_PAGES=2
TESSERACT_CMD=C:\Program Files\Tesseract-OCR\tesseract.exe
```

Ardindan:

```bash
npm run dev:stack
npm run verify:proxy:python
npm run verify:proxy:playwright
```

Python servis ayaga kaldirmak icin:

```bash
cd python-service
.venv/bin/python -m uvicorn main:app --host 127.0.0.1 --port 8000
```

## Temel Ortam Degiskenleri

Asagidaki degiskenler uygulamanin cekirdek calismasi icin onemlidir:

- `DATABASE_URL`
- `DATABASE_URL_WEB`
- `DATABASE_URL_WORKER`
- `DATABASE_URL_PUBLIC_API`
- `REDIS_URL`
- `NEXTAUTH_URL`
- `AUTH_TRUST_HOST`
- `APP_URL`
- `AUTH_SECRET`
- `TOTP_ENC_KEY`
- `PYTHON_SERVICE_URL`
- `SCRAPER_PROVIDER=python`
- `LOCAL_PROXY_ENABLED`
- `THREEPROXY_BIN`
- `THREEPROXY_LISTEN_HOST`
- `OUTBOUND_PROXY_URL`
- `PLAYWRIGHT_PROXY_ENABLED`
- `PLAYWRIGHT_PROXY_URL`
- `PLAYWRIGHT_PROXY_BYPASS`
- `EXTRACT_HTTP_RESOLVER`
- `EXTRACT_HTTP_FORCE_IPV4`
- `EXTRACT_MAX_CONCURRENT_REQUESTS`
- `EXTRACT_PER_HOST_MAX_CONCURRENT_REQUESTS`
- `EXTRACT_QUEUE_WAIT_TIMEOUT_MS`
- `EXTRACT_LOCAL_RESULT_CACHE_TTL_SEC`
- `CRAWL_STAGE2_ENABLED`
- `CRAWL_STAGE2_TIMEOUT_SECONDS`
- `CRAWL_STAGE2_MAX_CONCURRENCY`
- `CRAWL_STAGE2_SKIP_CONFIDENCE`
- `CRAWL_STAGE2_RENDER_WAIT_MS`
- `CRAWL_OCR_ENABLED`
- `CRAWL_OCR_MAX_PAGES`
- `CRAWL_OCR_RENDER_WAIT_MS`
- `CRAWL_OCR_LANG`
- `TESSERACT_CMD`
- `THREEPROXY_PORT`
- `OUTBOUND_PROXY_URL`
- `PLAYWRIGHT_PROXY_ENABLED`
- `EXTRACT_HTTP_RESOLVER`
- `EXTRACT_HTTP_FORCE_IPV4`
- `PLAYWRIGHT_PROXY_URL`
- `PLAYWRIGHT_PROXY_BYPASS`
- `GOOGLE_PLACES_API_KEY`
- `NEXT_PUBLIC_GOOGLE_MAPS_API_KEY`
- `SMTP_USER`
- `SMTP_PASS`
- `SMTP_FROM`
- `REQUIRE_EMAIL_VERIFICATION`
- `REQUIRE_2FA`
- `NEXT_PUBLIC_ENABLE_STRIPE_MOCK`
- `SECURITY_ANTIBOT_ENABLED`
- `SECURITY_ANTIBOT_PROXYCHECK_KEY`
- `SECURITY_ANTIBOT_ALLOWLIST_IPS`
- `SECURITY_ANTIBOT_CACHE_TTL_SEC`
- `SECURITY_ANTIBOT_TIMEOUT_MS`
- `SECURITY_ANTIBOT_TRUST_CDN_HEADERS`
- `SECURITY_ANTIBOT_TRUST_X_FORWARDED_FOR`
- `SECURITY_ANTIBOT_EXCLUDED_PATH_PREFIXES`
- `SECURITY_ANTIBOT_PROTECTED_API_PREFIXES`

Referans dosya: [deploy/env/production.env.example](deploy/env/production.env.example)

## Uretim Deploy Ozeti

Sunucuda kullanilan yol ve servis yapisi:

- App dizini: `/opt/zakrom`
- Production env: `/etc/zakrom/production.env`
- PM2 prosesleri:
  - `zakrom-web`
  - `zakrom-worker`
  - `zakrom-python`
- Nginx site dosyasi: `deploy/nginx/zakrom-ip.conf`
- Bootstrap script: `deploy/vps/bootstrap-ubuntu.sh`
- Cutover script: `deploy/vps/cutover-ubuntu.sh`
- SSH hardening script: `deploy/vps/harden-ssh.sh`

### Production Anti-Bot

Production icin anti-bot korumasi acik gelmelidir:

```bash
SECURITY_ANTIBOT_ENABLED=true
SECURITY_ANTIBOT_PROXYCHECK_KEY=your_proxycheck_key
SECURITY_ANTIBOT_ALLOWLIST_IPS=127.0.0.1,::1,YOUR_OFFICE_IP
SECURITY_ANTIBOT_TRUST_CDN_HEADERS=false
SECURITY_ANTIBOT_TRUST_X_FORWARDED_FOR=false
```

Notlar:

- Varsayilan olarak sadece Nginx'in yazdigi `X-Real-IP` guvenilir kabul edilir.
- Cloudflare benzeri bir CDN eklenirse ancak o zaman `SECURITY_ANTIBOT_TRUST_CDN_HEADERS=true` acilmalidir.
- Dogrudan internete acik origin'de `X-Forwarded-For` guvenilmez; bu nedenle varsayilan `false` kalmalidir.
- `deploy/env/production.env.example` dosyasi production icin uygun anti-bot varsayimlariyla guncellenmistir.

## Veritabani Notu

Bu repoda `User` tablosuna sonradan eklenen `apiKeyHash` ve `jwtValidFrom` alanlari icin migration eklendi. Yeni deploylarda `npx prisma migrate deploy` sonrasi gerekirse `npx prisma db push --accept-data-loss --skip-generate` ile schema esitlemesi yapilabilir. Temiz kurulumda once migration, sonra build alinmasi tavsiye edilir.

## Test ve Dogrulama

Kullanisli komutlar:

```bash
npx tsc -p tsconfig.json --noEmit
npm run build
npm run test:unit
npm run test:integration
python -m py_compile python-service/main.py
python -m pytest python-service/test_main_parsers.py -q
```

## Dokumantasyon

- [docs/GENEL_MIMARI_VE_TEKNIK_DOKUMAN_TR.md](docs/GENEL_MIMARI_VE_TEKNIK_DOKUMAN_TR.md)
- [docs/01_WEB_API_DOC_TR.md](docs/01_WEB_API_DOC_TR.md)
- [docs/09_FRONTEND_ENTEGRASYON_DOKUMANI_TR.md](docs/09_FRONTEND_ENTEGRASYON_DOKUMANI_TR.md)
- [docs/02_DATABASE_SCHEMA_DOC_TR.md](docs/02_DATABASE_SCHEMA_DOC_TR.md)
- [docs/03_WORKER_QUEUE_DOC_TR.md](docs/03_WORKER_QUEUE_DOC_TR.md)
- [docs/04_SEARCH_DISCOVERY_DOC_TR.md](docs/04_SEARCH_DISCOVERY_DOC_TR.md)
- [docs/05_SCRAPER_DOC_TR.md](docs/05_SCRAPER_DOC_TR.md)
- [docs/06_SECURITY_BILLING_DOC_TR.md](docs/06_SECURITY_BILLING_DOC_TR.md)
- [docs/07_OPERATION_RUNBOOK_DOC_TR.md](docs/07_OPERATION_RUNBOOK_DOC_TR.md)
- [docs/08_AUTH_USER_DOC_TR.md](docs/08_AUTH_USER_DOC_TR.md)

## Lisans

Tescilli yazilim. Tum haklari saklidir.
