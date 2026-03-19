# Search ve Discovery Dokumani

Bu belge arama mantigini, cache katmanlarini, deep search davranisini ve async izleme modelini aciklar.

## 1. Arama Giris Noktalari

- Dashboard route: `POST /api/dashboard/search`
- Public API: `POST /api/v1/search`
- Batch/wide search: `POST /api/dashboard/search/batch`
- Test route: `POST /api/test-search`
- Cekirdek mantik: `src/app/actions/search-places.ts`

## 2. Search Pipeline

Yuksek seviye akis:

1. Girdi Zod ile dogrulanir.
2. City ve keyword normalize edilir.
3. Rate limit ve credit guard'lari kontrol edilir.
4. Global cache, negative cache ve deep index bakilir.
5. Gerekirse Google Places gateway cagrilir.
6. Sonuclar filtrelenir, persist edilir ve credit metering uygulanir.
7. Search history ve report snapshot guncellenir.

## 3. Cache Katmanlari

Aktif cache yapilari:

- Redis search cache
- `SearchCache` tablosu
- negative cache
- city viewport cache
- `DeepQueryIndex`

Temel amaclar:

- ayni sorgularda API maliyetini dusurmek
- gereksiz deep fetch tekrarlarini azaltmak
- bos sonuc veren sorgulari kisa sureli negatif cache ile korumak

## 4. Deep Search

`deepSearch=true` oldugunda sistem daha genis kapsama icin ek fetch mantigi calistirabilir.

Kullanilan yaklasimlar:

- viewport/grid tabanli tarama
- prefill butce adaptasyonu
- lock ile duplicate derin tarama engelleme
- query heat ve ekonomi guardrail'lari

Ilgili env ornekleri:

- `DEEP_SEARCH_TTL_SECONDS`
- `SEARCH_LOCK_TTL_MS`
- `DEEP_INDEX_READ_ENABLED`
- `DEEP_PREFILL_ADAPTIVE_ENABLED`

## 5. Source ve Geo Context

Search request su alanlari destekler:

- `source`: `default` veya `explore`
- `geoContext.countryCode`
- `geoContext.stateCode`
- `geoContext.cityName`
- `flags.useMapScraper`

Bu alanlar lokasyon filtreleme, locale secimi ve bazi fallback davranislarini etkiler.

## 6. Async Search ve Wide Discovery

Her arama aninda sync donmez. Ozellikle daha buyuk veya batch akislar job modeline gecebilir.

Job modeli:

- polling: `/api/jobs/[jobId]`
- SSE: `/api/stream-search?jobId=...`

Wide discovery tarafinda:

- district/variant bazli daha genis kapsama denenebilir
- progress Redis'te ayrica tutulur
- batch config ile target unique, max variant ve credit cap sinirlanabilir

## 7. Metering ve Kredi Mantigi

Search tarafi yalnizca "yeni veri gelirse ucret yaz" modeliyle calismaz.

Sistemde:

- standart search maliyeti
- sayfa bazli ek maliyet
- cache hit ucreti
- batch/external billing modu
- plan bazli spend ceiling ve guardrail mantigi

mevcuttur.

## 8. Public API Ozeli

Public API tarafinda ek korumalar vardir:

- API key scope zorunlulugu
- rate limit
- idempotency key
- Business plan kosulu
- audit log

Bu nedenle dashboard ve public API ayni search cekirdegi uzerinden calissa da giris guvenligi farklidir.
