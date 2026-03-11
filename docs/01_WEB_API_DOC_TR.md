# Web ve API Dokumani

Bu belge web uygulamasi, internal route'lar ve public API tasarimini guncel haliyle ozetler.

Frontend gelistirici gozunden request/response, session, polling ve SSE detaylari icin ayri rehbere bak:

- `docs/09_FRONTEND_ENTEGRASYON_DOKUMANI_TR.md`

## 1. Web Uygulamasi

Web katmani Next.js App Router ile yazilmistir.

Ana alanlar:

- `src/app/page.tsx` : public landing
- `src/app/auth/*` : signin, signup, forgot, reset
- `src/app/dashboard/*` : ana urun paneli
- `src/app/admin/*` : yonetim ekranlari
- `src/app/pricing/*` ve `src/app/checkout/*` : billing ve mock checkout akislar

Production'da uygulama `next start -H 127.0.0.1 -p 3001` ile calisir.

## 2. Internal API Gruplari

### Auth API

- `/api/auth/signup`
- `/api/auth/login`
- `/api/auth/reset`
- `/api/auth/forgot`
- `/api/auth/verify`
- `/api/auth/2fa/verify`
- `/api/auth/[...nextauth]`

### Dashboard API

- `/api/dashboard/search`
- `/api/dashboard/unlock`
- `/api/dashboard/leads`
- `/api/dashboard/search-history`
- `/api/dashboard/reports/*`
- `/api/dashboard/billing/*`
- `/api/dashboard/api-key`

### Job ve stream endpoint'leri

- `/api/jobs/[jobId]`
- `/api/jobs/[jobId]/cancel`
- `/api/stream-search`
- `/api/search-status`
- `/api/exports/[jobId]`
- `/api/visual-exports/[jobId]`

### Admin API

- `/api/admin/users`
- `/api/admin/credits`
- `/api/admin/cache`
- `/api/admin/metrics`
- `/api/admin/queues`
- `/api/admin/health`
- `/api/admin/webhooks`

## 3. Public API v1

Ana endpoint:

- `POST /api/v1/search`

Davranis:

- `Authorization: Bearer <apiKey>` bekler.
- `Idempotency-Key` header'i varsayilan olarak zorunludur.
- API key scope kontrolu vardir.
- Business plan gerekir.
- Cache hit durumunda da kucuk credit metering uygulanabilir.
- Sonuc icinde search payload'i doner.

Body ozeti:

```json
{
  "city": "Istanbul",
  "keyword": "dis klinigi",
  "deepSearch": false,
  "pageToken": "optional"
}
```

## 4. Auth Kararlari

- Provider listesi bos, yani Google OAuth yok.
- `trustHost: true` aktif.
- Session stratejisi JWT.
- Protected path mantigi `authorized` callback ile yonetilir.

## 5. Signup ve Login Akisi

### Signup

- JSON body alir.
- Rate limit uygular.
- Email duplicate durumda email enumeration yapmamak icin generic basari donebilir.
- Kullaniciyi varsayilan olarak `FREE` tier ile olusturur.
- `REQUIRE_EMAIL_VERIFICATION=true` ise verification token olusturur ve mail gonderir.

### Login

- Credentials provider kullanir.
- Email verification gerekiyorsa verify edilmemis hesaplari reject eder.
- 2FA aktifse OTP bekler.

## 6. Real-time ve Progress

Arama ve enrichment sonuclari gercek zamanli guncellenebilir:

- Redis job status key'leri
- Redis pub-sub kanallari
- SSE tabanli istemci guncellemeleri

Bu katman özellikle unlock ve arka plan arama akislari icin onemlidir.

## 7. Web Dokumani Icinde Bilinmesi Gereken Production Notlari

- Nginx public trafigi `127.0.0.1:3001`'e proxy eder.
- Python servisine web dogrudan acik degildir; Node tarafindan `PYTHON_SERVICE_URL=http://127.0.0.1:8000` ile erisilir.
- Middleware dosyasi halen kullaniliyor; Next 16 bunu ileride `proxy` konvansiyonuna tasimayi oneriyor.
