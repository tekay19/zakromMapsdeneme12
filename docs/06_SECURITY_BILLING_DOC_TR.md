# Security ve Billing Dokumani

Bu belge auth, API, admin ve odeme katmanlarinin guncel davranisini ozetler.

## 1. Auth ve Session Guvenligi

- NextAuth credentials-only modda calisir.
- Session strategy JWT'dir.
- `jwtValidFrom` ile tum aktif token'lar topluca gecersiz kilinabilir.
- `sessionNonce` ile session rotation / invalidation guclendirilir.
- Super admin oturumlari 2FA aktif degilse acilmaz.

## 2. Giris ve Hesap Koruma Katmanlari

- email normalize etme
- password hash verification
- email verification gate
- email OTP veya TOTP 2FA
- recovery code fallback
- banned user engeli
- rate limit
- audit log

## 3. Public API Guvenligi

- Bearer API key
- scope enforcement
- expiry/revocation kontrolu
- per-user ve per-IP rate limit
- idempotency key zorunlulugu
- audit log
- Business plan kosulu

Legacy not:

- `User.apiKeyHash` alani halen gecis uyumlulugu icin okunabilir.

## 4. Admin Guvenligi

- `requireAdmin` capability tabanli yetkilendirme kullanir.
- Hassas aksiyonlarda step-up dogrulama istenebilir.
- Backup, refund, webhook replay ve kullanici mutasyonlari audit log yazar.
- Impersonation destegi vardir ve session dogrulamasi ile korunur.

## 5. Scraper Guvenligi

- SSRF guard
- localhost-only Python servis kullanimi
- normalize edilmis hata kodlari
- proxy ve rendering ayarlarinin kontrollu okunmasi

## 6. Anti-Bot ve Edge Guvenligi

Ilgili env alanlari:

- `SECURITY_ANTIBOT_ENABLED`
- `SECURITY_ANTIBOT_PROXYCHECK_KEY`
- `SECURITY_ANTIBOT_ALLOWLIST_IPS`
- `SECURITY_ANTIBOT_TRUST_CDN_HEADERS`
- `SECURITY_ANTIBOT_TRUST_X_FORWARDED_FOR`
- `SECURITY_ANTIBOT_EXCLUDED_PATH_PREFIXES`
- `SECURITY_ANTIBOT_PROTECTED_API_PREFIXES`

Varsayilan yaklasim:

- origin dogrudan internete aciksa forwarded header'lara guvenme
- CDN arkasinda degilsen `TRUST_CDN_HEADERS=false`

## 7. Plan ve Kredi Modeli

Planlar:

- `FREE`
- `STARTER`
- `PRO` (UI adi Growth)
- `BUSINESS`

Plan farklari:

- search sonucu limitleri
- export formatlari
- email enrichment hakki
- visual export aylik limiti
- API erisimi
- history saklama suresi

## 8. Finansal Kayit Modeli

Temel tablolar:

- `CreditTransaction`
- `PaymentRecord`
- `RefundRequest`
- `RefundRecord`
- `StripeWebhookEvent`

Tipik hareketler:

- search charge
- export charge
- unlock charge
- visual export charge
- topup / subscription checkout
- refund / iade

## 9. Stripe Durumu

Uygulama iki modu da destekler:

- canli Stripe checkout + webhook
- `NEXT_PUBLIC_ENABLE_STRIPE_MOCK` ile mock checkout UX

Yani sistem "sadece mock" degildir; production icin webhook isleyicisi ve payment kayitlari mevcuttur.

## 10. Refund Mantigi

Refund iki ana kaynaktan gelebilir:

- enrichment tarafinda basarisiz hedefler
- admin / Stripe odakli manuel veya yari-otomatik iade akisleri

Refund kayitlari hem kredi ledger'ina hem finansal tablo katmanina iz birakir.
