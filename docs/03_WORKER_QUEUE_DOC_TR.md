# Worker ve Queue Dokumani

Bu belge BullMQ worker topolojisini anlatir.

## 1. Worker Bootstrap

Girisi:

- `scripts/start-worker.ts`

Startup davranisi:

- environment yukler
- scraper provider config dogrular
- database role config dogrular
- search, export, enrichment ve visual export worker'larini import eder
- Redis heartbeat yazar

Heartbeat anahtari:

- varsayilan key: `worker:heartbeat:main`

## 2. Aktif Kuyruklar

### Search queue

- queue: `search-queue`
- dosya: `src/lib/worker/search-worker.ts`
- normal arama ve batch wide discovery islerini yurutur

### Enrichment queue

- queue: `enrichment-jobs`
- dosya: `src/lib/worker/enrichment-worker.ts`
- website scrape, maps detail fallback, search fallback ve refund akisini yonetir

### Export queue

- queue: `export-jobs`
- dosya: `src/lib/worker/export-worker.ts`
- CSV / XLSX / JSON disa aktarimlarini yapar

### Visual export queue

- queue: `visual-export-jobs`
- dosya: `src/lib/worker/visual-export-worker.ts`
- headless map heatmap export uretir

## 3. Enrichment Worker Ozeti

Akis:

1. `Place` kaydini yukler.
2. Website eksikse `scrapePlaceDetails` ile ek veri denemesi yapar.
3. Hala website yoksa `searchFallback` deneyebilir.
4. Website varsa Python `/extract` zinciri uzerinden scrape eder.
5. Sonuclari `Place` kaydina persist eder.
6. Redis pub-sub ile UI gunceller.
7. Retry ve refund kurallarini uygular.

Refund notu:

- Basarisiz hedef ve retry hakki tukenmisse place bazli refund verilebilir.
- Varsayilan refund maliyeti su an 5 credit mantigi ile islenmektedir.

## 4. Search Worker Ozeti

- Search job durumunu Redis key'lerinde tutar.
- Search sonucu tamamlaninca `job:<jobId>:result` yazilir.
- Wide discovery batch akislarini da ayni worker ele alir.

## 5. Export Worker Ozeti

- En fazla belirli sayida kaydi export eder.
- `includeEmails` aktifse unlocked lead'lerde best-effort enrichment deneyebilir.
- XLSX icin `ExcelJS` kullanir.

## 6. Visual Export Worker Ozeti

- `puppeteer` kullanir.
- Google Maps heatmap ekranini headless render eder.
- Bu kisim scraper mimarisinden ayridir; burada browser kullanimina halen ihtiyac vardir.

## 7. Operasyon Notlari

- PM2 altinda worker iki instance ile calisabilir.
- Redis ayakta degilse worker baslamaz.
- Build basarili olmadan worker restart edilmemelidir.
- Long-running islerde job status ve pub-sub birlikte izlenmelidir.
