# Frontend Entegrasyon Dokumani

Bu belge frontend gelistiricinin auth, search, polling, SSE ve hata parse davranislarini hizli anlayabilmesi icin hazirlandi.

## 1. Temel Calisma Modeli

- Frontend ve backend ayni Next.js uygulamasi icindedir.
- Session NextAuth cookie'leri ile tasinir.
- Ayrik refresh token akisi yoktur.
- Bazi istekler aninda sonuc doner, bazi istekler `jobId` ile async izlenir.

## 2. Hata Formati

Projede tek bir hata envelope'u yoktur. UI parser su sirayi denemelidir:

1. `message`
2. `error`
3. `code`
4. generic fallback

Tipik cevap sekilleri:

- `{ ok: false, message: "..." }`
- `{ ok: false, code: "...", message: "..." }`
- `{ error: "..." }`

## 3. Auth UX

Login olasi cevaplari:

- direkt basarili session
- OTP gerekli
- email verification gerekli

Frontend bu nedenle tek bir "200 ise dashboard'a git" mantigi ile yazilmamalidir.

## 4. Dashboard Search UX

Endpoint:

- `POST /api/dashboard/search`

UI iki cevap turunu desteklemelidir:

- `mode: "data"`
- `mode: "job"`

Job modunda:

1. `jobId` saklanir
2. `/api/jobs/[jobId]` polling baslar
3. gerekiyorsa `/api/stream-search?jobId=...` baglantisi acilir

## 5. SSE Event'leri

Event tipleri:

- `place_update`
- `enrichment_progress`
- `timeout`

Heartbeat yorum satiri seklinde gelir:

```text
: heartbeat
```

Frontend:

- reconnect/backoff stratejisi kullanmali
- 401/403/404 durumlarini baglanti kopmasi degil yetki problemi olarak ele almali

## 6. Unlock ve Enrichment UX

Unlock endpoint:

- `POST /api/dashboard/unlock`

Beklenen davranis:

- secili kayitlar icin unlock baslatilir
- worker gerekiyorsa job/progress mantigi devreye girer
- place kartlari SSE ile kademeli guncellenir

## 7. Export UX

Structured export:

- `POST /api/dashboard/export/start`
- sonra `/api/exports/[jobId]`

Visual export:

- `POST /api/dashboard/visual-export/start`
- sonra `/api/visual-exports/[jobId]`

UI su alanlari gostermelidir:

- plan uygun mu
- kredi yeterli mi
- aylik visual export limiti doldu mu
- islem processing / completed / failed mi

## 8. Public API Ayrimi

Dashboard frontend ile public API ayni sey degildir.

Public API:

- cookie ile degil API key ile calisir
- Business plan ister
- idempotency key ister
- scope kontrol eder

Frontend dokumanini yazarken bu iki modeli karistirma.

## 9. Onerilen UI Durumlari

- loading
- empty
- partial data
- async processing
- retryable failure
- insufficient credits
- rate limited
- unauthorized / banned
