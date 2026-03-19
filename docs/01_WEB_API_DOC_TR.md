# Web ve API Dokumani

Bu belge UI alanlarini, internal API gruplarini ve public API davranisini guncel haliyle toplar.

## 1. Web Uygulamasi Alanlari

- Public marketing: `/`, `/pricing`, `/solutions`, `/guides`, `/faq`, `/sss`
- Auth: `/auth/signin`, `/auth/signup`, `/auth/forgot`, `/auth/reset`, `/auth/verify-email`
- Dashboard: `/dashboard`, `/dashboard/leads`, `/dashboard/analytics`, `/dashboard/settings`
- Admin: `/admin` ve alt moduller
- Yasal sayfalar: gizlilik, cerez, kullanim kosullari

## 2. Internal API Gruplari

### Auth

- `/api/auth/signup`
- `/api/auth/login`
- `/api/auth/forgot`
- `/api/auth/reset`
- `/api/auth/verify`
- `/api/auth/2fa/verify`
- `/api/auth/[...nextauth]`

### Account

- `/api/account/profile`
- `/api/account/password`
- `/api/account/delete`
- `/api/account/email/change`
- `/api/account/email/verify`
- `/api/account/2fa/email`
- `/api/account/2fa/totp/setup`
- `/api/account/2fa/totp/verify`
- `/api/account/2fa/totp/disable`
- `/api/account/2fa/recovery-codes`

### Dashboard

- `/api/dashboard/search`
- `/api/dashboard/search/batch`
- `/api/dashboard/search-history`
- `/api/dashboard/search-history/[historyId]/results`
- `/api/dashboard/reports/history`
- `/api/dashboard/reports/[reportId]`
- `/api/dashboard/leads`
- `/api/dashboard/unlock`
- `/api/dashboard/enriched`
- `/api/dashboard/analytics/summary`
- `/api/dashboard/credit-summary`
- `/api/dashboard/credit-history`
- `/api/dashboard/billing/checkout`
- `/api/dashboard/billing/topup`
- `/api/dashboard/billing/portal`
- `/api/dashboard/refunds`
- `/api/dashboard/export/start`
- `/api/dashboard/visual-export/start`

### Async izleme

- `/api/jobs/[jobId]`
- `/api/jobs/[jobId]/cancel`
- `/api/stream-search`
- `/api/search-status`
- `/api/exports/[jobId]`
- `/api/visual-exports/[jobId]`

### Admin

- `/api/admin/users`
- `/api/admin/credits`
- `/api/admin/cache`
- `/api/admin/flags`
- `/api/admin/infrastructure/flags`
- `/api/admin/metrics`
- `/api/admin/queues`
- `/api/admin/health`
- `/api/admin/stats`
- `/api/admin/backups`
- `/api/admin/audit-log/export`
- `/api/admin/refunds/*`
- `/api/admin/webhooks`
- `/api/admin/webhooks/[id]/replay`

### Sistem

- `/api/security/csp-report`
- `/api/webhooks/stripe`
- `/api/test-search`

## 3. Dashboard Search Davranisi

`POST /api/dashboard/search`

Body ozeti:

```json
{
  "city": "Istanbul",
  "keyword": "spor salonu",
  "pageToken": "optional",
  "deepSearch": false,
  "source": "default",
  "geoContext": {
    "countryCode": "TR",
    "stateCode": "34",
    "cityName": "Istanbul"
  },
  "flags": {
    "useMapScraper": false
  }
}
```

Muhtemel cevap modlari:

- `mode: "data"`: sonuc hemen doner
- `mode: "job"`: uzun sureli is worker'a yazilir, `jobId` doner

## 4. Public API v1

Ana endpoint:

- `POST /api/v1/search`

Kurallar:

- `Authorization: Bearer <apiKey>` zorunlu
- `Idempotency-Key` varsayilan olarak zorunlu
- API key scope kontrolu var
- API key expiry/revocation kontrolu var
- User ve IP rate limit var
- Business plan gerekir
- Audit log yazilir

Body:

```json
{
  "city": "Istanbul",
  "keyword": "dentist",
  "deepSearch": false,
  "pageToken": "optional"
}
```

Notlar:

- Legacy `User.apiKeyHash` fallback yolu halen migration gecisi icin desteklenir.
- API sonucunda sync cevap alinabilir; ana mantik `searchPlacesInternal` uzerinden yurur.

## 5. Job ve SSE Modeli

Polling:

- `GET /api/jobs/[jobId]`
- status, result, error ve progress bilgisi dondurur

Cancel:

- `POST /api/jobs/[jobId]/cancel`
- enrichment isini iptal eder, uygun durumlarda refund hesaplar

SSE:

- `GET /api/stream-search?jobId=...`
- `place_update` ve `enrichment_progress` event'leri yayinlanir
- kullanici basina baglanti limiti ve idle timeout korumasi vardir

## 6. Admin API Davranisi

- Tum admin route'lari capability tabanli `requireAdmin` korumasi kullanir.
- Hassas aksiyonlarda step-up dogrulama istenebilir.
- Backups, webhook replay ve refund onay/red gibi islemler audit log yazar.
- Queue ve health endpoint'leri operasyon paneli icin anlik durum verisi saglar.
