# Worker ve Queue Dokumani

Bu belge worker bootstrap yapisini, aktif kuyruklari ve job izleme modelini anlatir.

## 1. Worker Bootstrap

Giris noktasi:

- `scripts/start-worker.ts`

Startup sirasinda:

1. `.env` yuklenir.
2. Worker DB role config dogrulanir.
3. Scraper provider config dogrulanir.
4. Search, export, enrichment ve visual export worker'lari import edilir.
5. Redis heartbeat yazilmaya baslanir.

Heartbeat:

- key: `worker:heartbeat:main` varsayilani
- interval ve TTL env ile ayarlanabilir

## 2. Aktif Kuyruklar

### Search queue

- queue name: `search-queue`
- producer: `src/lib/queue/search-queue.ts`
- consumer: `src/lib/worker/search-worker.ts`
- kullanim: single search ve batch/wide search

### Enrichment queue

- queue name: `enrichment-jobs`
- consumer: `src/lib/worker/enrichment-worker.ts`
- kullanim: email/social enrichment, maps detail fallback, refund tetikleme

### Export queue

- queue name: `export-jobs`
- consumer: `src/lib/worker/export-worker.ts`
- kullanim: CSV / XLSX / JSON export

### Visual export queue

- queue name: `visual-export-jobs`
- consumer: `src/lib/worker/visual-export-worker.ts`
- kullanim: PNG / PDF harita export

## 3. Search Job Modeli

`search-queue` iki ana payload tipi tasir:

- `single`
- `batch`

Batch modunda ilce/genisletilmis varyantlar ve credit cap gibi alanlar bulunabilir.

Job sonuc izleri tipik olarak Redis'te tutulur:

- `job:<jobId>:userId`
- `job:<jobId>:status`
- `job:<jobId>:result`
- `job:<jobId>:error`

## 4. Enrichment Worker Davranisi

Akis:

1. `Place` kaydini yukler.
2. Website eksik veya yetersizse `scrapePlaceDetails` fallback'ini dener.
3. Hala eksikse `searchFallback` ile temas verisi arayabilir.
4. Website varsa Python extraction zinciri cagrilir.
5. Sonuclar `Place` kaydina yazilir.
6. `search:updates:<jobId>` kanalina place-level event yayinlanir.
7. `enrich:progress:<jobId>` kanalina aggregate progress yayinlanir.
8. Retryable hata varsa BullMQ retry kullanilir.
9. Son deneme de basarisizsa refund mantigi devreye girebilir.

## 5. Export Worker Davranisi

- En fazla 2000 kayit export eder.
- Kullanici planina gore export format izni kontrol edilmis olarak gelir.
- `includeEmails=true` ise unlocked kayitlarda best-effort enrichment denenebilir.
- Sonuc Redis'te gecici olarak saklanir.

## 6. Visual Export Worker Davranisi

- Harita tabanli PNG/PDF export uretir.
- Credit ve aylik limit kontrolleri request tarafinda yapilir.
- Sonuc ayri indirme endpoint'i ile alinur.

## 7. Job Izleme

Polling endpoint:

- `GET /api/jobs/[jobId]`

Donen temel alanlar:

- `status`
- `result`
- `error`
- `progress`

Iptal endpoint:

- `POST /api/jobs/[jobId]/cancel`

Bu endpoint enrichment islerinde kalan hedeflere gore refund hesaplayabilir.

## 8. Operasyonel Notlar

- Worker offline iken export/unlock/visual export gibi akislar bilincli sekilde engellenir.
- Queue metrikleri admin API uzerinden okunabilir.
- Worker prosesi PM2 veya benzeri process manager altinda ayri process olarak kosmalidir.
