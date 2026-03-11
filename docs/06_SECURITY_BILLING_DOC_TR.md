# Security ve Billing Dokumani

Bu belge guvenlik ve billing katmaninin bugunku davranisini ozetler.

## 1. Auth ve Session Guvenligi

- NextAuth credentials-only modda calisir.
- `trustHost: true` aktiftir.
- Session strategy: JWT
- `jwtValidFrom` ile aktif session'lar gecersiz kilinabilir.
- Email verification production'da acik tutulabilir.
- 2FA email veya TOTP tabanli olabilir, ancak kullanici / admin bazinda kapatilabilir.

## 2. Signup / Login Koruma Katmanlari

- Signup rate limit
- Login tarafinda email verification kontrolu
- OTP gereksinimi
- Audit log
- Banned user engeli

## 3. Public API Guvenligi

- Bearer API key
- scope kontrolu
- expiration / revocation kontrolu
- user + IP rate limit
- idempotency key
- audit log

Legacy `apiKeyHash` fallback yolu halen migration uyumlulugu icin vardir.

## 4. Scraper Guvenligi

- SSRF guard
- localhost-only Python servis
- hata kodu normalize etme
- public acik port kullanmama

## 5. Altyapi Sertlestirme

VPS tarafinda:

- UFW
- fail2ban
- Redis localhost bind
- PostgreSQL localhost bind
- Python localhost bind
- root SSH login kapali
- password SSH login kapali
- deploy user + SSH key ile erisim

## 6. Credit Modeli

Credit hareketleri `CreditTransaction` tablosunda tutulur.

Tipik hareketler:

- arama maliyeti
- cache hit maliyeti
- email unlock
- refund
- topup / billing olaylari

## 7. Stripe Durumu

Su anki urun karari:

- `NEXT_PUBLIC_ENABLE_STRIPE_MOCK=true`
- mock billing akisi aktif
- gercek public beta icin canli Stripe zorunlu degil

Bu nedenle dokumanlarda billing mantigi anlatilirken canli webhook bagimliligi varsayilmamalidir.

## 8. Refund Mantigi

Enrichment tarafinda hedef site basarisizsa veya anlamli sonuc cikmazsa refund mantigi devreye girebilir. Worker tarafinda place bazli refund islenir ve `CreditTransaction` kaydi olusturulur.

## 9. Operasyonel Tavsiye

- Secret'lari sadece `/etc/zakrom/production.env` icinde tutun.
- `.env` symlink ile app dizinine baglanmali.
- Auth veya User schema degisikliklerinde migration kontrolu yapin.
