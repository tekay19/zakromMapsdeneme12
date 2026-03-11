# Search ve Discovery Dokumani

Bu belge arama, cache, deep search ve wide discovery mantigini ozetler.

## 1. Arama Giris Noktalari

- Dashboard aramasi
- Internal action tabanli arama
- Public API `POST /api/v1/search`
- Batch / wide search job akisi

## 2. Cache Katmanlari

Arama maliyetini dusurmek icin iki katmanli cache kullanilir:

- Redis
- PostgreSQL `SearchCache`

Cache hit davranisi:

- Internal web akisinda kullanici deneyimi hizlanir.
- Public API tarafinda cache hit olsa bile abuse engellemek icin metering uygulanabilir.

## 3. Search Input Normalize Etme

Arama anahtarlari normalize edilerek cache key uretilir.

Tipik parametreler:

- city
- keyword
- deepSearch
- pageToken

Bu key uzerinden global cache lookup yapilir.

## 4. Deep Search

`deepSearch=true` kullanildiginda sistem daha genis ve maliyetli bir arama davranisi kullanabilir.

Kontrol edilen alanlar:

- API budget cap
- prefill sayfa limiti
- concurrency
- negative cache davranisi

Ilgili env ornekleri:

- `DEEP_SEARCH_API_BUDGET_CAP`
- `DEEP_SEARCH_PREFILL_PAGES_CAP`
- `MAX_API_CALLS_PER_SEARCH`

## 5. Wide Discovery

Worker batch modu ile ilce / district yayilimli daha genis arama yapabilir.

Wide discovery daha cok su hedefler icin vardir:

- yuksek kapsama
- daha fazla unique place bulma
- daha buyuk tier kullanicilarina genis tarama sunma

Ilgili env ornekleri:

- `WIDE_DISCOVERY_ENABLED`
- `WIDE_DISCOVERY_CANARY_PERCENT`
- `WIDE_DISCOVERY_ALLOWED_TIERS`
- `WIDE_DISCOVERY_TARGET_UNIQUE`

## 6. Public API Search Kurallari

`/api/v1/search` icin:

- Bearer API key zorunlu
- Business plan zorunlu
- scope kontrolu var
- rate limit var
- idempotency zorunlu
- audit log yazilir

## 7. Search Sonrasi Veri Akisi

Arama sonucu tipik olarak:

- `Place`
- `Lead`
- `SearchHistory`
- `SearchReport`

katmanlarina yansir veya cache'de tutulur.

## 8. Uygulama Icinde Guncel Varsayim

Scraper provider secimi search sonucu bulunan website kayitlarinin zenginlestirilmesinde Python provider uzerindendir. Legacy crawl mimarisi bu discovery dokumaninin disindadir.
