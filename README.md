# ZAKROM

Zakrom, sehir + anahtar kelime bazli isletme aramasi yapan, bulunan kayitlari kullanici bazli lead listesine yazan, unlock edilen kayitlari Python tabanli enrichment servisi ile zenginlestiren ve sonucu export/API olarak sunan bir B2B veri toplama uygulamasidir.

## Uygulama Ozeti

- Web ve API katmani: Next.js 16 + React 19 + TypeScript
- Kimlik dogrulama: NextAuth v5 beta, credentials-only, JWT session
- Veri katmani: PostgreSQL + Prisma
- Cache / lock / queue / pub-sub: Redis
- Arka plan isleri: BullMQ worker prosesi
- Scraper servisi: FastAPI + aiohttp + BeautifulSoup
- Odeme ve abonelik: Stripe checkout + webhook destegi, istenirse mock checkout UX

Canli topoloji:

```text
Internet
  -> Nginx :80 / :443
  -> Next.js web :3001 (localhost)
  -> BullMQ worker
  -> Python scraper :8000 (localhost)
  -> PostgreSQL :5432 (localhost)
  -> Redis :6379 (localhost)
```

## Ana Moduller

- Dashboard search, search history, cached result reuse ve report snapshot
- Lead listesi, email unlock ve enrichment progress takibi
- CSV / XLSX / JSON export ve PNG / PDF visual export
- Public API `POST /api/v1/search`
- Super admin paneli: users, credits, queues, cache, flags, metrics, refunds, backups, webhook replay
- Auth akisleri: signup, login, email verify, reset password, email OTP, TOTP, recovery code

## Hizli Baslangic

Gereksinimler:

- Node.js 20+
- PostgreSQL 15+
- Redis 7+
- Python 3.10+

Kurulum:

```bash
npm install
npx prisma generate
npx prisma migrate dev

cd python-service
python -m venv .venv
.venv/bin/pip install -r requirements.txt
cd ..
```

Calistirma:

```bash
npm run dev
npm run dev:worker
cd python-service && .venv/bin/python -m uvicorn main:app --host 127.0.0.1 --port 8000
```

Windows tarafinda yardimci local stack scriptleri:

```bash
npm run dev:stack
npm run dev:stack:status
npm run dev:stack:restart
npm run dev:stack:stop
```

## Kritik Ortam Degiskenleri

Uygulamayi ayaga kaldirmak icin en az su alanlar doldurulmalidir:

- `DATABASE_URL`
- `DATABASE_URL_WEB`
- `DATABASE_URL_WORKER`
- `DATABASE_URL_PUBLIC_API`
- `REDIS_URL`
- `NEXTAUTH_URL`
- `APP_URL`
- `AUTH_SECRET`
- `TOTP_ENC_KEY`
- `PYTHON_SERVICE_URL`
- `SCRAPER_PROVIDER=python`
- `GOOGLE_PLACES_API_KEY`
- `NEXT_PUBLIC_GOOGLE_MAPS_API_KEY`

Auth / mail:

- `SMTP_USER`
- `SMTP_PASS`
- `SMTP_FROM`
- `REQUIRE_EMAIL_VERIFICATION`
- `REQUIRE_2FA`

Billing / Stripe:

- `STRIPE_SECRET_KEY`
- `STRIPE_WEBHOOK_SECRET`
- `STRIPE_STARTER_PRICE_ID`
- `STRIPE_PRO_PRICE_ID`
- `STRIPE_BUSINESS_PRICE_ID`
- `NEXT_PUBLIC_ENABLE_STRIPE_MOCK`

Security / anti-bot:

- `SECURITY_ANTIBOT_ENABLED`
- `SECURITY_ANTIBOT_PROXYCHECK_KEY`
- `SECURITY_ANTIBOT_ALLOWLIST_IPS`
- `SECURITY_ANTIBOT_TRUST_CDN_HEADERS`
- `SECURITY_ANTIBOT_TRUST_X_FORWARDED_FOR`

Scraper / proxy / OCR:

- `OUTBOUND_PROXY_URL`
- `PROXY_LIST`
- `PLAYWRIGHT_PROXY_ENABLED`
- `PLAYWRIGHT_PROXY_URL`
- `EXTRACT_MAX_CONCURRENT_REQUESTS`
- `CRAWL_STAGE2_ENABLED`
- `CRAWL_OCR_ENABLED`
- `TESSERACT_CMD`

Referans: `deploy/env/production.env.example`

## Onemli Davranislar

- Auth modeli credentials-only; sosyal login aktif degil.
- Search hem sync cevap hem de job tabanli async akis dondurebilir.
- Public API tarafinda Business plan, API key, scope, rate limit ve idempotency korumasi vardir.
- Worker ayri proses olarak calismalidir; export, enrichment ve bazi search akisleri worker gerektirir.
- SSE kanali `stream-search` uzerinden enrichment progress ve place update event'leri yayinlar.
- Stripe entegrasyonu canli webhook isleyebilir; mock mod yalnizca checkout UX kolaylastirmasi icindir.

## Yararlı Komutlar

```bash
npm run build
npm run lint
npm run test:unit
npm run test:integration
npm run test:concurrency
npm run verify:python-scraper:mock
npm run verify:proxy:python
npm run verify:proxy:playwright
python -m py_compile python-service/main.py
python -m pytest python-service/test_main_parsers.py -q
```

## Dokumantasyon Haritasi

- `docs/GENEL_MIMARI_VE_TEKNIK_DOKUMAN_TR.md`
- `docs/01_WEB_API_DOC_TR.md`
- `docs/02_DATABASE_SCHEMA_DOC_TR.md`
- `docs/03_WORKER_QUEUE_DOC_TR.md`
- `docs/04_SEARCH_DISCOVERY_DOC_TR.md`
- `docs/05_SCRAPER_DOC_TR.md`
- `docs/06_SECURITY_BILLING_DOC_TR.md`
- `docs/07_OPERATION_RUNBOOK_DOC_TR.md`
- `docs/08_AUTH_USER_DOC_TR.md`
- `docs/09_FRONTEND_ENTEGRASYON_DOKUMANI_TR.md`
- `docs/10_YAYIN_SONRASI_HAFTA_HAFTA_GUNCELLEME_PLANI_TR.md`
- `docs/11_ADMIN_USER_DASHBOARD_6_HAFTALIK_BAKIM_PLANI_TR.md`
- `deploy/vps/GO_LIVE_TR.md`

## Lisans

Tescilli yazilim. Tum haklari saklidir.
