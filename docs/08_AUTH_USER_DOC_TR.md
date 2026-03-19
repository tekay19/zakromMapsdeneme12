# Auth ve Kullanici Yonetimi Dokumani

Bu belge auth stratejisini, 2FA modelini ve kullanici yonetimi davranislarini aciklar.

## 1. Auth Stratejisi

- NextAuth v5 beta kullanilir.
- `providers: []`, yani sosyal login aktif degildir.
- Giris modeli credentials-only'dir.
- Session stratejisi JWT'dir.
- Ozel refresh token endpoint'i yoktur.

## 2. Signup

Endpoint:

- `POST /api/auth/signup`

Temel davranis:

- email normalize edilir
- sifre politikasi uygulanir
- duplicate durumlari bilgi sizdirmayacak sekilde ele alinabilir
- varsayilan tier `FREE`
- varsayilan kredi plan konfigune gore atanir
- email verification aciksa kullanici dogrulama bekler

## 3. Login

Endpoint:

- `POST /api/auth/login`

Akis:

1. email normalize edilir
2. kullanici bulunur
3. email verification gerekiyorsa kontrol edilir
4. password verify edilir
5. 2FA gerekiyorsa direkt oturum verilmez
6. OTP dogrulaninca session olusur

## 4. 2FA Modeli

Desteklenen yontemler:

- email OTP
- TOTP
- recovery code

Kullanici alanlari:

- `twoFactorEnabled`
- `twoFactorEmailEnabled`
- `twoFactorTotpEnabled`
- `totpSecretEnc`

Account API endpoint'leri:

- `/api/account/2fa/email`
- `/api/account/2fa/totp/setup`
- `/api/account/2fa/totp/verify`
- `/api/account/2fa/totp/disable`
- `/api/account/2fa/recovery-codes`

## 5. Email ve Sifre Akislari

- `POST /api/auth/forgot`
- `POST /api/auth/reset`
- `POST /api/auth/verify`
- `POST /api/account/email/change`
- `POST /api/account/email/verify`

Token tablolari:

- `PasswordResetToken`
- `EmailVerificationToken`
- `EmailChangeToken`
- `TwoFactorToken`

## 6. Session ve Invalidasyon

Session tarafinda iki kritik koruma vardir:

- `jwtValidFrom`
- `sessionNonce`

Bu alanlar sayesinde:

- tum oturumlar topluca dusurulebilir
- impersonation/session rotation daha guvenli hale gelir

## 7. Rol ve Yetki Modeli

Enum:

- `USER`
- `SUPER_ADMIN`

Admin capability mantigi:

- `src/lib/admin/access.ts`
- `src/lib/auth/admin-guard.ts`

Super admin kullanicilarinda 2FA devre disiysa oturum engellenir.

## 8. Kullanici Yonetimi Alanlari

Dashboard/account API ile:

- profil guncelleme
- sifre degistirme
- email degistirme
- account silme

Admin API ile:

- tier degistirme
- credit ayarlama
- rol degistirme
- ban/unban
- API key yonetimi
- impersonation
- sync islemleri

## 9. Dikkat Edilmesi Gerekenler

- `trustHost: true` aktif olsa da uygulama Nginx arkasinda ve kontrollu origin ile kosulmalidir.
- `REQUIRE_EMAIL_VERIFICATION` ve `REQUIRE_2FA` production'da acik tutulmasi tavsiye edilen alanlardir.
- SMTP ayarlari eksikse email OTP ve verification akislarinin tamamlanmasi beklenmez.
