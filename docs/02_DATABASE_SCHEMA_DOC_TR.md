# Veritabani ve Prisma Dokumani

Bu belge `prisma/schema.prisma` uzerinden guncel veri modelini ozetler.

## 1. Ana Domain Tablolari

### User

Kullanici, auth ve abonelik omurgasidir.

Onemli alanlar:

- kimlik: `id`, `email`, `name`, `image`
- auth: `passwordHash`, `emailVerified`
- 2FA: `twoFactorEnabled`, `twoFactorEmailEnabled`, `twoFactorTotpEnabled`, `totpSecretEnc`
- session kontrolu: `jwtValidFrom`, `sessionNonce`
- hesap durumu: `failedLoginCount`, `lockUntil`, `banned`, `bannedReason`
- plan ve bakiye: `credits`, `subscriptionTier`
- billing baglantilari: `stripeCustomerId`, `stripeSubscriptionId`, `stripePriceId`
- rol: `role`

### ApiKey

Public API key tablosudur.

- `keyHash`
- `fingerprint`
- `scopes`
- `rateLimitPerMin`
- `expiresAt`
- `revokedAt`

### Place

Global isletme kaydidir.

- Google Places kimligi: `googleId`
- temel alanlar: `name`, `address`, `phone`, `website`, `rating`
- konum: `latitude`, `longitude`
- siniflandirma: `types`
- enrichment sonucu: `emails`, `phones`, `socials`, `emailScores`
- scrape telemetry: `scrapeStatus`, `scrapeAttemptCount`, `scrapeFailureCode`, `scrapeDurationMs`

### Lead

Kullaniciya bagli place kaydidir.

- `userId`
- `placeId`
- `status`
- `emailUnlocked`
- `emailUnlockedAt`

Her kullanici-place cifti benzersizdir: `@@unique([userId, placeId])`

### SearchHistory

Kullanici aramalarinin temel kaydidir.

- `city`
- `keyword`
- `resultCount`
- `createdAt`

### SearchReport

Arama snapshot ve rapor tablosudur.

- `searchHistoryId`
- `status`
- `reportVersion`
- `snapshot`
- `errorReason`

### SearchCache ve DeepQueryIndex

Search performansi icin iki yardimci tablo:

- `SearchCache`: query bazli JSON sonuc cache'i
- `DeepQueryIndex`: normalized city/keyword bazli deep discovery indeks kaydi

## 2. Billing ve Finans Tablolari

### CreditTransaction

Tum bakiye hareketleri ledger mantigi ile burada tutulur.

- `amount`
- `type`
- `description`
- `metadata`

### PaymentRecord

Stripe checkout/subscription/topup omurgasidir.

- `kind`
- `status`
- `amountCaptured`
- `amountRefunded`
- `stripeCheckoutSessionId`
- `stripePaymentIntentId`
- `stripeInvoiceId`
- `stripeSubscriptionId`

### RefundRequest

Kullanici veya sistem kaynakli refund talebidir.

- `processingMode`
- `status`
- `requestedAmount`
- `reason`
- `adminDecisionNote`

### RefundRecord

Gercek refund islem kaydidir.

- `status`
- `providerStatus`
- `amount`
- `idempotencyKey`
- `stripeRefundId`
- `lastError`

### StripeWebhookEvent ve WebhookReplayAttempt

- Gelen Stripe event'leri kalici olarak saklanir.
- Replay denemeleri ayri tabloda izlenir.

## 3. Auth ve Guvenlik Tablolari

- `Session`
- `Account`
- `VerificationToken`
- `PasswordResetToken`
- `EmailVerificationToken`
- `EmailChangeToken`
- `TwoFactorToken`
- `TwoFactorRecoveryCode`
- `UserStepUpSession`
- `AuditLog`

## 4. Enum'lar

Baslica enum'lar:

- `UserRole`: `USER`, `SUPER_ADMIN`
- `SearchReportStatus`: `READY`, `SOURCE_EXPIRED`, `FAILED`
- `TwoFactorTokenPurpose`: `LOGIN`, `STEP_UP`
- `PaymentRecordKind`
- `PaymentRecordStatus`
- `RefundProcessingMode`
- `RefundRequestStatus`
- `WebhookReplayAttemptStatus`

## 5. Iliski Ozetleri

- Bir `User` birden cok `Lead`, `ApiKey`, `CreditTransaction`, `PaymentRecord`, `RefundRequest` ve `AuditLog` kaydina sahiptir.
- Bir `Place` birden cok kullaniciya ait `Lead` ile iliskilidir.
- Bir `SearchHistory` sifir veya bir adet `SearchReport` ile iliskilidir.
- Bir `PaymentRecord` sifir veya daha fazla `RefundRequest` ve `RefundRecord` ile iliskilidir.

## 6. Prisma Komutlari

```bash
npx prisma generate
npx prisma migrate dev
npx prisma migrate deploy
npx prisma studio
```

## 7. Operasyonel Notlar

- Uretimde role-separated connection string'ler kullanilabilir: web, worker, public_api.
- `apiKeyHash` alani halen legacy public API uyumlulugu icin bulunur; yeni model `ApiKey` tablosudur.
- `jwtValidFrom` ve `sessionNonce` birlikte session invalidation mekanigini destekler.
- Finansal kayitlar yalniz bakiye gostergesi degil, audit izi olarak da tutulur.
