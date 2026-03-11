# Frontend Entegrasyon Dokumani

Bu belge frontend gelistiricinin uygulama ile entegre olurken ihtiyac duyacagi endpoint, auth, session, polling, SSE ve hata davranislarini tek yerde toplar.

## 1. Temel Calisma Modeli

- Frontend ayni origin altinda Next.js uygulamasi ile konusur.
- Auth icin custom refresh token endpoint yoktur.
- Session, NextAuth cookie'leri ile tasinir.
- Login veya 2FA basarili oldugunda backend `redirectUrl` doner; frontend bu URL'ye yonlenir.
- Session yenileme mantigi frontend tarafinda custom token rotation ile degil, NextAuth session cookie ve `/api/auth/session` akisi ile cozulur.

## 2. Hata Formati Gercegi

Projede tek tip hata envelope'u yoktur. Frontend bunu bilerek parse etmelidir.

En yaygin formlar:

- auth route'lari: `{ ok: false, message: string }`
- dashboard route'lari: `{ ok: false, error: string }`
- api-key / billing route'lari: `{ ok: false, code: string, error: string }`
- jobs route: `{ error: string }`

Pratik onerilen parser:

1. once `message`
2. sonra `error`
3. sonra `code`
4. yoksa generic fallback

## 3. Auth ve Session

### 3.1 Signup

Endpoint:

- `POST /api/auth/signup`

Body:

```json
{
  "name": "Semih",
  "email": "semih@zakrom.com",
  "password": "Semih12345!"
}
```

Basarili cevap:

```json
{
  "ok": true,
  "message": "Kayit olusturuldu. E-posta dogrulayiniz."
}
```

Notlar:

- duplicate email durumunda da generic basari donebilir
- frontend bunu "eger hesap varsa mailini kontrol et" turu bir UX ile ele almali

### 3.2 Login

Endpoint:

- `POST /api/auth/login`

Body:

```json
{
  "email": "semih@zakrom.com",
  "password": "Semih12345!"
}
```

Iki farkli basarili senaryo vardir.

#### A. Direkt login

```json
{
  "ok": true,
  "redirectUrl": "/dashboard"
}
```

#### B. 2FA gerekli

```json
{
  "ok": true,
  "requiresTwoFactor": true,
  "methods": ["email", "totp"]
}
```

Frontend davranisi:

- `requiresTwoFactor=true` ise sifre formunu OTP ekranina cevir
- kullaniciya email kodu ve/veya TOTP alani goster

### 3.3 2FA Verify

Endpoint:

- `POST /api/auth/2fa/verify`

Body:

```json
{
  "email": "semih@zakrom.com",
  "code": "123456"
}
```

Basarili cevap:

```json
{
  "ok": true,
  "redirectUrl": "/dashboard"
}
```

### 3.4 Session Yenileme

Custom refresh token endpoint yoktur.

Frontend icin kural:

- cookie tabanli auth kullan
- session durumunu NextAuth route'lari uzerinden oku
- ihtiyac halinde `GET /api/auth/session` ile kullanici session'ini kontrol et
- 401 durumunda login ekranina dus

Yani "refresh token rotate et" tipi custom bir SPA auth katmani bu projede yoktur.

## 4. Hesap Ayarlari Endpoint'leri

### Profil

- `GET /api/account/profile`
- `PATCH /api/account/profile`
- `PUT /api/account/profile`

`GET` donusu:

```json
{
  "ok": true,
  "profile": {
    "name": "Semih",
    "email": "semih@zakrom.com",
    "emailVerified": "2026-03-11T10:00:00.000Z",
    "createdAt": "2026-03-11T09:00:00.000Z",
    "lastLoginAt": "2026-03-11T10:20:00.000Z",
    "lastLoginIp": "1.2.3.4",
    "twoFactorEnabled": true,
    "twoFactorEmailEnabled": true,
    "twoFactorTotpEnabled": false,
    "hasPassword": true
  }
}
```

`PATCH/PUT` body:

```json
{
  "name": "Yeni Isim"
}
```

### Sifre degistirme

- `POST /api/account/password`
- `PUT /api/account/password`

Body:

```json
{
  "currentPassword": "EskiSifre123!",
  "newPassword": "YeniSifre123!"
}
```

### Email 2FA ac/kapat

- `POST /api/account/2fa/email`

Body:

```json
{
  "enabled": true
}
```

### TOTP setup

- `POST /api/account/2fa/totp/setup`

Donus:

```json
{
  "ok": true,
  "secret": "...",
  "otpauthUrl": "otpauth://...",
  "qrDataUrl": "data:image/png;base64,..."
}
```

### TOTP verify

- `POST /api/account/2fa/totp/verify`

Body:

```json
{
  "secret": "BASE32SECRET",
  "code": "123456"
}
```

### TOTP disable

- `POST /api/account/2fa/totp/disable`

Genel UI onerisi:

- setup -> QR goster
- verify -> kod gir
- success -> account profile'i tekrar refetch et

## 5. Dashboard Search Akisi

### 5.1 Search request

Endpoint:

- `POST /api/dashboard/search`

Body:

```json
{
  "city": "Istanbul",
  "keyword": "dis klinigi",
  "deepSearch": false,
  "pageToken": "optional",
  "source": "default",
  "flags": {
    "useMapScraper": false
  }
}
```

Iki farkli cevap tipi vardir.

#### A. Data mode

```json
{
  "ok": true,
  "mode": "data",
  "data": [],
  "nextPageToken": null,
  "effectiveSource": "default",
  "chargedCredits": 10,
  "historyId": "xxx",
  "reportId": "yyy",
  "credits": 120
}
```

#### B. Job mode

```json
{
  "ok": true,
  "mode": "job",
  "jobId": "abc123",
  "message": "Search queued"
}
```

Frontend davranisi:

- `mode=data` ise tabloyu dogrudan doldur
- `mode=job` ise polling + SSE baslat

### 5.2 Job polling

Endpoint:

- `GET /api/jobs/[jobId]`

Tipik cevap:

```json
{
  "jobId": "abc123",
  "status": "processing",
  "result": null,
  "error": null,
  "progress": {
    "...": "job tipine gore degisir"
  }
}
```

Olası `status` degerleri:

- `processing`
- `completed`
- `failed`
- `missing`

### 5.3 Search SSE

Endpoint:

- `GET /api/stream-search?jobId=<jobId>`

Event tipleri:

- `place_update`
- `enrichment_progress`

Heartbeat:

- server `: heartbeat` comment event'leri yollar

Timeout:

- idle timeout olursa `event: timeout` gelebilir

Frontend onerisi:

- once polling ile baslat
- SSE baglanabilirse progress'i daha akici guncelle
- SSE kapanirsa polling fallback devam etsin

## 6. Unlock / Enrichment Akisi

Endpoint:

- `POST /api/dashboard/unlock`

Body:

```json
{
  "placeIds": ["google-place-id-1", "google-place-id-2"]
}
```

Donus yapisi action sonucuna gore degisir ama temel kural:

- `ok=true` ise unlock job veya toplu sonuc akisi baslamistir
- sonrasi genellikle job status ve SSE ile izlenir

Frontend tarafinda:

- place bazli loading state goster
- optimistic credit dusumu yapma; sunucu sonucunu bekle
- refund ihtimali oldugu icin final state'i server verisinden oku

## 7. Credit, API Key ve Billing

### Credit history

- `GET /api/dashboard/credit-history?limit=50`

### API key status / create / revoke

- `GET /api/dashboard/api-key`
- `POST /api/dashboard/api-key`
- `DELETE /api/dashboard/api-key`

Bu route'larin ortak envelope'u:

```json
{
  "ok": true,
  "data": {}
}
```

### Billing

- `POST /api/dashboard/billing/checkout`
- `POST /api/dashboard/billing/topup`
- `POST /api/dashboard/billing/portal`

Not:

- Sistem su an Stripe mock mode ile de calisabilir
- frontend canli checkout zorunlu varsaymamalidir

## 8. Report, History ve Export Endpoint'leri

Frontend icin kritik route gruplari:

- `GET /api/dashboard/search-history`
- `GET /api/dashboard/search-history/[historyId]/results`
- `GET /api/dashboard/reports/history`
- `GET /api/dashboard/reports/[reportId]`
- `POST /api/dashboard/export/start`
- `GET /api/exports/[jobId]`
- `GET /api/visual-exports/[jobId]`

Genel kural:

- start route bir job baslatir
- sonuc route'lari polling ile izlenir
- job tamamlaninca UI download linki veya sonuc payload'i gosterir

## 9. Admin Frontend Notlari

Admin panelinde route gruplari:

- `/api/admin/users`
- `/api/admin/users/[id]`
- `/api/admin/users/[id]/credits`
- `/api/admin/users/[id]/role`
- `/api/admin/users/[id]/ban`
- `/api/admin/metrics`
- `/api/admin/queues`
- `/api/admin/health`

Frontend kural:

- admin ekranlari rol bazli korunmali
- 401 ve 403 durumlari ayri ele alinmali
- admin mutation'larindan sonra ilgili listeyi refetch etmek daha guvenlidir

## 10. Frontend Uygulama Tavsiyeleri

### Request wrapper

Tum fetch'lerde su sirayi kullan:

1. `res.ok` kontrol et
2. body'yi json parse et
3. hata mesaji icin `message || error || code`
4. 401 ise sign-in'e yonlendir
5. 429 ise `Retry-After` okuyup retry UX goster

### Session UX

- login sonrasinda `redirectUrl`'ye yonlen
- app mount oldugunda session'i server state'ten kontrol et
- refresh token mantigi kurma

### Search UX

- `mode=data` ve `mode=job` ayrimini zorunlu destekle
- polling + SSE hibrit model kullan
- long job'larda cancel / retry arayuzu dusun

### Typing onerisi

Frontend tarafinda route bazli typed client yazmak cok faydalidir. En azindan su union'lari ayri tanimla:

- auth responses
- dashboard search responses
- job status responses
- api key responses
- account profile responses

## 11. Kaynak Dosyalar

Bu belge icin basvurulacak ana dosyalar:

- `src/app/api/auth/login/route.ts`
- `src/app/api/auth/2fa/verify/route.ts`
- `src/app/api/auth/signup/route.ts`
- `src/app/api/dashboard/search/route.ts`
- `src/app/api/dashboard/unlock/route.ts`
- `src/app/api/jobs/[jobId]/route.ts`
- `src/app/api/stream-search/route.ts`
- `src/app/api/account/profile/route.ts`
- `src/app/api/account/password/route.ts`
- `src/app/api/account/2fa/email/route.ts`
- `src/app/api/account/2fa/totp/setup/route.ts`
- `src/app/api/account/2fa/totp/verify/route.ts`
