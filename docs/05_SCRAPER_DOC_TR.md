# Scraper Dokumani

Bu belge aktif scraper yapisini ve Node -> Python entegrasyonunu anlatir.

## 1. Aktif Provider Yapisi

- provider factory: `src/lib/scraper/provider-factory.ts`
- aktif provider: Python scraper provider
- bridge dosyasi: `src/lib/scraper/providers/python-scraper.ts`

Node katmani dogrudan buyuk extraction mantigi tasimaz; asil extraction Python servisindedir.

## 2. Node -> Python Bridge Sorumluluklari

- URL normalize etme
- SSRF guard ve host kontrolleri
- timeout ve hata normalize etme
- Python response sanitize etme
- provider bazli diagnostics toplama

## 3. Python Servis Endpoint'leri

Ana endpoint'ler:

- `POST /extract`
- `POST /scan`
- `POST /place-details`
- `POST /fallback-search`
- `GET /` health

## 4. Python Extraction Akisi

`python-service/main.py` icinde yuksek seviyede:

1. HTTP session pool hazirlanir.
2. Proxy ve resolver modu belirlenir.
3. Hedef URL fetch edilir.
4. HTML parse edilir.
5. Email/sosyal adaylari farkli kaynaklardan toplanir.
6. Gerekirse ek sayfa veya stage-2 mantigi calisir.
7. Sonuc evidence/diagnostics ile birlikte doner.

## 5. Desteklenen Kaynak Tipleri

Ornek email kaynaklari:

- `mailto`
- `json_ld`
- visible text regex
- obfuscated text cozumleme
- Cloudflare `cfemail`
- inline script tarama
- form/action veya attribute tabanli ipuclari

Ek zenginlestirme:

- telefon
- sosyal profil linkleri
- place detail fallback
- fallback search ile dolayli temas bulma

## 6. Proxy ve Ag Davranisi

Desteklenen modlar:

- `OUTBOUND_PROXY_URL`
- `PROXY_LIST`
- Playwright icin ayri proxy config
- threaded resolver / default resolver secimi
- IPv4 zorlamasi

Bu ayarlar hem Python extraction hem de bazi rendering fallback adimlarini etkiler.

## 7. OCR ve Stage-2

Opsiyonel kabiliyetler:

- `CRAWL_STAGE2_ENABLED`
- `CRAWL_OCR_ENABLED`
- `TESSERACT_CMD`

Bu katmanlar ozellikle ilk HTML fetch'te acik sinyal bulunamazsa devreye girebilir.

## 8. Performans ve Guvenlik Notlari

- `aiohttp` pool ve DNS cache kullanilir.
- Early exit mantigi ile yeterli confidence olusunca tarama erken bitebilir.
- HTML boyutu ve inline script tarama limitleri env ile kontrol edilir.
- Python servisinin public internete acilmasi tavsiye edilmez; localhost arkasinda calismalidir.
