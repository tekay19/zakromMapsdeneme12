# Auth ve Kullanici Yonetimi Dokumani

Bu belge guncel auth akislarini ve kullanici yonetimi davranislarini aciklar.

## 1. Auth Stratejisi

- Provider listesi bos
- Yani sosyal login yok
- Giris modeli credentials-only
- Session JWT uzerinden yurur

## 2. Signup

Endpoint:

- `/api/auth/signup`

Kurallar:

- JSON body bekler
- email validasyonu vardir
- sifre en az 10 karakter olmali
- kucuk harf, buyuk harf, rakam ve sembol icermeli
- IP / client bazli rate limit vardir

Varsayilan create davranisi:

- `subscriptionTier = FREE`
- varsayilan kredi: `PLANS.FREE`
- email verification gerekiyorsa `emailVerified = null`
- email tabanli 2FA varsayilan olarak acik create edilebilir

## 3. Login

Credentials authorize akisi:

- email normalize edilir
- user bulunur
- email verification gerekiyorsa kontrol edilir
- sifre dogrulanir
- 2FA gerekiyorsa OTP beklenir
- basariliysa JWT session olusur

## 4. 2FA Katmanlari

Desteklenen modlar:

- email OTP
- TOTP

Kullanici bazli alanlar:

- `twoFactorEnabled`
- `twoFactorEmailEnabled`
- `twoFactorTotpEnabled`
- `totpSecretEnc`

Production env:

- `REQUIRE_EMAIL_VERIFICATION=true`
- `REQUIRE_2FA=true`

Not: Seed veya admin scriptleri ile belli hesaplarda 2FA manuel olarak kapatilabilir.

## 5. Admin Roller

Rol enum'u:

- `USER`
- `SUPPORT`
- `ADMIN`
- `SUPER_ADMIN`

Role hierarchy yardimci mantigi:

- `src/lib/auth/admin-guard.ts`

Bu katman admin route'larinda yetki kontrolu yapar.

## 6. Kullanici Durumu

`User` modeli icinde:

- `banned`
- `bannedAt`
- `bannedBy`
- `bannedReason`
- `jwtValidFrom`

`jwtValidFrom` sifre reset veya ban gibi durumlarda aktif tokenlari invalid etmek icin kullanilir.

## 7. Email Akislari

Mailer:

- `src/lib/auth/email.ts`

Aktif mailler:

- password reset
- verification
- login OTP
- email change
- login alert
- admin alert

SMTP su an Gmail servis modeli ile calisacak sekilde yazilmistir.

## 8. Team Hesaplari

Takim hesaplarini olusturmak icin repo icinde script vardir:

- `scripts/seed-team-accounts.ts`

Bu script:

- 8 hesabi upsert eder
- admin ve normal hesaplari ayirir
- tum hesaplarda 2FA'yi kapatir

## 9. Dikkat Edilmesi Gerekenler

- Google OAuth bu dokumanin disindadir; kapatilmis durumdadir.
- Canli ortamda auth bozulursa once env, sonra DB schema, sonra NextAuth config kontrol edilmelidir.
