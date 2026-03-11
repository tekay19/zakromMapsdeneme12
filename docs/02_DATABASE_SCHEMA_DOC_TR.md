# Veritabani ve Prisma Dokumani

Bu belge PostgreSQL + Prisma veri modelinin guncel halini ozetler.

## 1. Ana Tablolar

### User

Temel alanlar:

- kimlik: `id`, `email`, `name`
- auth: `passwordHash`, `emailVerified`
- 2FA: `twoFactorEnabled`, `twoFactorEmailEnabled`, `twoFactorTotpEnabled`, `totpSecretEnc`
- account state: `failedLoginCount`, `lockUntil`, `lastLoginAt`, `lastLoginIp`, `lastLoginUserAgent`
- billing: `credits`, `subscriptionTier`
- admin: `role`, `banned`, `bannedAt`, `bannedBy`, `bannedReason`
- session invalidation: `jwtValidFrom`
- legacy/public api uyumlulugu: `apiKeyHash`

### ApiKey

Modern public API key tablosudur.

- `keyHash`
- `fingerprint`
- `scopes`
- `rateLimitPerMin`
- `expiresAt`
- `revokedAt`

### Place

Arama sonucu bulunan isletme kaydidir.

- temel isletme alanlari
- `emails`, `phones`, `socials`
- enrichment durum alanlari
- scrape hata / sure alanlari

### Lead

Kullaniciya bagli place secimidir.

- `userId`
- `placeId`
- `emailUnlocked`
- `emailUnlockedAt`

### SearchHistory ve SearchReport

- arama gecmisi
- rapor snapshot
- rapor durumu

### CreditTransaction

Tum credit hareketlerinin ledger tablosudur.

### AuditLog

Auth, admin ve API aksiyonlari icin audit katmanidir.

### Diger auth tablolari

- `Session`
- `Account`
- `PasswordResetToken`
- `EmailVerificationToken`
- `EmailChangeToken`
- `TwoFactorToken`
- `VerificationToken`

## 2. Prisma Yonetimi

Onemli komutlar:

```bash
npx prisma generate
npx prisma migrate dev
npx prisma migrate deploy
npx prisma db push --accept-data-loss --skip-generate
```

## 3. Son Ogrenim: Migration Disiplini

Canli deploy sirasinda `User.apiKeyHash` ve `User.jwtValidFrom` alanlarinin schema'da olup migration zincirinde eksik kalmasi signup hatasina neden oldu. Bu nedenle su kural artik zorunludur:

- `schema.prisma` icin eklenen her yeni kolon migration ile gelmelidir.
- Ozellikle `User` modeli degistiginde temiz database kurulumunda `migrate deploy` tek basina yetiyor mu kontrol edilmelidir.
- Supheli durumlarda production build oncesi `prisma db push` ile schema esitlemesi yapilabilir.

## 4. Yeni Eklenen Migration'lar

Bu repo icinde asagidaki migration'lar eklendi:

- `20260311104500_add_legacy_api_key_hash_column`
- `20260311105000_add_user_jwt_valid_from`

Amaclari:

- eski `apiKeyHash` kullanimlarini kirilmadan calistirmak
- JWT invalidation alanini tum ortamlarda garanti etmek

## 5. Role ve Tenant Notlari

- `UserRole`: `USER`, `SUPPORT`, `ADMIN`, `SUPER_ADMIN`
- Public API icin role-separated prisma kullanimi desteklenir.
- Ortam degiskenleriyle role separation gevsek veya strict modda calisabilir.

## 6. Temiz Veritabani Kurulumu

Sunucuda sifirdan kurulum gerekiyorsa tipik sira:

```bash
dropdb --if-exists zakrom
createdb -O zakrom zakrom
npx prisma migrate deploy
npx prisma db push --accept-data-loss --skip-generate
npx prisma generate
```

Bu akis production'da son sorunlari cozen en guvenli yoldur.
