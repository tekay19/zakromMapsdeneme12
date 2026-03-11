# Scraper Dokumani

Bu belge aktif scraper yapisini anlatir. Guncel sistemde Node katmani yalnizca bridge gorevi gorur; asil extraction mantigi Python servisindedir.

## 1. Aktif Provider

- factory: `src/lib/scraper/provider-factory.ts`
- aktif provider: `PythonScraperProvider`
- tek aktif servis: `PYTHON_SERVICE_URL`

Legacy crawl provider kullanilmamaktadir.

## 2. Node -> Python Bridge

Dosya:

- `src/lib/scraper/providers/python-scraper.ts`

Ana sorumluluklar:

- URL normalize etme
- SSRF guard uygulama
- timeout yonetimi
- Python endpoint cagirma
- response sanitize etme
- failure code normalize etme

Ana endpoint:

- `POST /extract`

Ek endpoint'ler:

- `POST /scan`
- `POST /place-details`
- `POST /fallback-search`
- `GET /` health

## 3. Python Extraction Akisi

Dosya:

- `python-service/main.py`

Yuksek seviyede akis:

1. URL normalize edilir.
2. HTTP session pool kullanilir.
3. Ana sayfa fetch edilir.
4. Gerekli follow-up sayfalar secilir.
5. E-posta adaylari birden fazla kaynaktan toplanir.
6. Evidence ve diagnostics bilgileri donulur.
7. Node katmani sonucu `Place` kaydina yazar.

## 4. E-posta Kaynaklari

Aktif extraction kaynaklari:

- `mailto`
- `json_ld`
- visible text regex
- obfuscated text
- Cloudflare `data-cfemail`
- script concat
- attribute tabanli email alanlari

## 5. Performans Kararlari

Guncel hiz / performans iyilestirmeleri:

- `aiohttp` connection pool
- DNS cache TTL
- early exit mantigi
- follow-up sayfa onceliklendirmesi
- asset / non-html URL filtreleme
- gorunen metin filtreleme
- gereksiz crawl akislarinin kaldirilmasi

Konfigurasyon ornekleri:

- `EXTRACT_HTTP_POOL_LIMIT`
- `EXTRACT_HTTP_POOL_PER_HOST`
- `EXTRACT_HTTP_DNS_CACHE_TTL_SEC`
- `EXTRACT_EARLY_EXIT_CONFIDENCE`
- `EXTRACT_TARGET_EMAIL_COUNT`

## 6. Hata Siniflari

Node katmaninda normalize edilen bazi failure code'lar:

- `INVALID_URL`
- `DNS_ERROR`
- `NETWORK_TIMEOUT`
- `ROBOTS_DENIED`
- `HTTP_4XX`
- `HTTP_5XX`
- `SERVICE_UNAVAILABLE`
- `SSRF_BLOCKED`
- `UNKNOWN`

Bu kodlar UI ve refund mantiginda kullanilir.

## 7. Guvenlik

- SSRF guard aktif tutulmasi tavsiye edilir.
- Python servis public'e acilmamalidir.
- `PYTHON_SERVICE_URL` localhost kalmalidir.
- Proxy list destegi vardir ama varsayilan zorunlu degildir.

## 8. Bilinen Sinirlar

- Cok agir JS-rendered sitelerde coverage sinirli olabilir.
- Extraction kalitesi website yapisina baglidir.
- Browser fallback ana enrichment yolu degildir.
