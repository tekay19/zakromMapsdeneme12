CREATE EXTENSION IF NOT EXISTS pgcrypto;

DO $$
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'WebhookReplayAttemptStatus') THEN
        CREATE TYPE "WebhookReplayAttemptStatus" AS ENUM ('PENDING', 'SUCCEEDED', 'FAILED');
    END IF;

    IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'PaymentRecordKind') THEN
        CREATE TYPE "PaymentRecordKind" AS ENUM ('CREDIT_TOPUP', 'SUBSCRIPTION_CHECKOUT', 'SUBSCRIPTION_RENEWAL');
    END IF;

    IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'PaymentRecordStatus') THEN
        CREATE TYPE "PaymentRecordStatus" AS ENUM ('PENDING', 'SUCCEEDED', 'FAILED', 'CANCELED', 'PARTIALLY_REFUNDED', 'REFUNDED');
    END IF;

    IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'RefundProcessingMode') THEN
        CREATE TYPE "RefundProcessingMode" AS ENUM ('ADMIN_APPROVAL_REQUIRED', 'AUTO_PROCESS_ELIGIBLE');
    END IF;

    IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'RefundRequestStatus') THEN
        CREATE TYPE "RefundRequestStatus" AS ENUM ('PENDING', 'APPROVED', 'REJECTED', 'PROCESSING', 'COMPLETED', 'FAILED');
    END IF;

    IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'RefundRecordStatus') THEN
        CREATE TYPE "RefundRecordStatus" AS ENUM ('PENDING', 'SUCCEEDED', 'FAILED', 'CANCELED', 'REQUIRES_ACTION');
    END IF;
END $$;

ALTER TABLE "User"
ADD COLUMN IF NOT EXISTS "sessionNonce" UUID NOT NULL DEFAULT gen_random_uuid();

DO $$
BEGIN
    IF EXISTS (
        SELECT 1
        FROM information_schema.columns
        WHERE table_name = 'AuditLog'
          AND column_name = 'userId'
    ) AND NOT EXISTS (
        SELECT 1
        FROM information_schema.columns
        WHERE table_name = 'AuditLog'
          AND column_name = 'actorUserId'
    ) THEN
        ALTER TABLE "AuditLog" RENAME COLUMN "userId" TO "actorUserId";
    END IF;
END $$;

ALTER TABLE "AuditLog"
ADD COLUMN IF NOT EXISTS "actorRole" "UserRole",
ADD COLUMN IF NOT EXISTS "targetType" TEXT,
ADD COLUMN IF NOT EXISTS "targetId" TEXT,
ADD COLUMN IF NOT EXISTS "diff" JSONB,
ADD COLUMN IF NOT EXISTS "result" TEXT;

CREATE TABLE IF NOT EXISTS "PaymentRecord" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "kind" "PaymentRecordKind" NOT NULL,
    "status" "PaymentRecordStatus" NOT NULL DEFAULT 'PENDING',
    "provider" TEXT NOT NULL DEFAULT 'stripe',
    "currency" TEXT NOT NULL DEFAULT 'usd',
    "amountCaptured" INTEGER NOT NULL,
    "amountRefunded" INTEGER NOT NULL DEFAULT 0,
    "stripeCheckoutSessionId" TEXT,
    "stripePaymentIntentId" TEXT,
    "stripeChargeId" TEXT,
    "stripeInvoiceId" TEXT,
    "stripeSubscriptionId" TEXT,
    "stripeCustomerId" TEXT,
    "description" TEXT,
    "metadata" JSONB,
    "completedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "PaymentRecord_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "PaymentRecord_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE TABLE IF NOT EXISTS "RefundRequest" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "paymentRecordId" TEXT NOT NULL,
    "reviewedByUserId" TEXT,
    "processingMode" "RefundProcessingMode" NOT NULL DEFAULT 'ADMIN_APPROVAL_REQUIRED',
    "status" "RefundRequestStatus" NOT NULL DEFAULT 'PENDING',
    "requestedAmount" INTEGER NOT NULL,
    "reason" TEXT NOT NULL,
    "adminDecisionNote" TEXT,
    "metadata" JSONB,
    "reviewedAt" TIMESTAMP(3),
    "completedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "RefundRequest_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "RefundRequest_paymentRecordId_fkey" FOREIGN KEY ("paymentRecordId") REFERENCES "PaymentRecord"("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "RefundRequest_reviewedByUserId_fkey" FOREIGN KEY ("reviewedByUserId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE,
    CONSTRAINT "RefundRequest_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE TABLE IF NOT EXISTS "RefundRecord" (
    "id" TEXT NOT NULL,
    "paymentRecordId" TEXT NOT NULL,
    "refundRequestId" TEXT,
    "actorUserId" TEXT,
    "provider" TEXT NOT NULL DEFAULT 'stripe',
    "status" "RefundRecordStatus" NOT NULL DEFAULT 'PENDING',
    "providerStatus" TEXT,
    "amount" INTEGER NOT NULL,
    "currency" TEXT NOT NULL DEFAULT 'usd',
    "reason" TEXT,
    "idempotencyKey" TEXT NOT NULL,
    "stripeRefundId" TEXT,
    "stripePaymentIntentId" TEXT,
    "stripeChargeId" TEXT,
    "requestId" TEXT,
    "lastError" TEXT,
    "metadata" JSONB,
    "completedAt" TIMESTAMP(3),
    "webhookSyncedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "RefundRecord_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "RefundRecord_actorUserId_fkey" FOREIGN KEY ("actorUserId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE,
    CONSTRAINT "RefundRecord_paymentRecordId_fkey" FOREIGN KEY ("paymentRecordId") REFERENCES "PaymentRecord"("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "RefundRecord_refundRequestId_fkey" FOREIGN KEY ("refundRequestId") REFERENCES "RefundRequest"("id") ON DELETE SET NULL ON UPDATE CASCADE
);

CREATE TABLE IF NOT EXISTS "WebhookReplayAttempt" (
    "id" TEXT NOT NULL,
    "webhookEventId" TEXT NOT NULL,
    "actorUserId" TEXT NOT NULL,
    "startedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "completedAt" TIMESTAMP(3),
    "status" "WebhookReplayAttemptStatus" NOT NULL DEFAULT 'PENDING',
    "error" TEXT,
    "requestId" TEXT,
    CONSTRAINT "WebhookReplayAttempt_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "WebhookReplayAttempt_actorUserId_fkey" FOREIGN KEY ("actorUserId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "WebhookReplayAttempt_webhookEventId_fkey" FOREIGN KEY ("webhookEventId") REFERENCES "StripeWebhookEvent"("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE UNIQUE INDEX IF NOT EXISTS "PaymentRecord_stripeCheckoutSessionId_key" ON "PaymentRecord"("stripeCheckoutSessionId");
CREATE UNIQUE INDEX IF NOT EXISTS "PaymentRecord_stripePaymentIntentId_key" ON "PaymentRecord"("stripePaymentIntentId");
CREATE UNIQUE INDEX IF NOT EXISTS "PaymentRecord_stripeInvoiceId_key" ON "PaymentRecord"("stripeInvoiceId");
CREATE UNIQUE INDEX IF NOT EXISTS "RefundRecord_idempotencyKey_key" ON "RefundRecord"("idempotencyKey");
CREATE UNIQUE INDEX IF NOT EXISTS "RefundRecord_stripeRefundId_key" ON "RefundRecord"("stripeRefundId");

CREATE INDEX IF NOT EXISTS "User_sessionNonce_idx" ON "User"("sessionNonce");
CREATE INDEX IF NOT EXISTS "AuditLog_actorUserId_idx" ON "AuditLog"("actorUserId");
CREATE INDEX IF NOT EXISTS "AuditLog_targetType_targetId_idx" ON "AuditLog"("targetType", "targetId");
CREATE INDEX IF NOT EXISTS "PaymentRecord_createdAt_idx" ON "PaymentRecord"("createdAt");
CREATE INDEX IF NOT EXISTS "PaymentRecord_status_createdAt_idx" ON "PaymentRecord"("status", "createdAt");
CREATE INDEX IF NOT EXISTS "PaymentRecord_stripeChargeId_idx" ON "PaymentRecord"("stripeChargeId");
CREATE INDEX IF NOT EXISTS "PaymentRecord_stripeSubscriptionId_idx" ON "PaymentRecord"("stripeSubscriptionId");
CREATE INDEX IF NOT EXISTS "PaymentRecord_userId_createdAt_idx" ON "PaymentRecord"("userId", "createdAt");
CREATE INDEX IF NOT EXISTS "RefundRequest_createdAt_idx" ON "RefundRequest"("createdAt");
CREATE INDEX IF NOT EXISTS "RefundRequest_paymentRecordId_createdAt_idx" ON "RefundRequest"("paymentRecordId", "createdAt");
CREATE INDEX IF NOT EXISTS "RefundRequest_status_createdAt_idx" ON "RefundRequest"("status", "createdAt");
CREATE INDEX IF NOT EXISTS "RefundRequest_userId_createdAt_idx" ON "RefundRequest"("userId", "createdAt");
CREATE INDEX IF NOT EXISTS "RefundRecord_createdAt_idx" ON "RefundRecord"("createdAt");
CREATE INDEX IF NOT EXISTS "RefundRecord_paymentRecordId_createdAt_idx" ON "RefundRecord"("paymentRecordId", "createdAt");
CREATE INDEX IF NOT EXISTS "RefundRecord_refundRequestId_idx" ON "RefundRecord"("refundRequestId");
CREATE INDEX IF NOT EXISTS "RefundRecord_status_createdAt_idx" ON "RefundRecord"("status", "createdAt");
CREATE INDEX IF NOT EXISTS "RefundRecord_stripeChargeId_idx" ON "RefundRecord"("stripeChargeId");
CREATE INDEX IF NOT EXISTS "WebhookReplayAttempt_actorUserId_startedAt_idx" ON "WebhookReplayAttempt"("actorUserId", "startedAt");
CREATE INDEX IF NOT EXISTS "WebhookReplayAttempt_webhookEventId_startedAt_idx" ON "WebhookReplayAttempt"("webhookEventId", "startedAt");
CREATE INDEX IF NOT EXISTS "WebhookReplayAttempt_status_startedAt_idx" ON "WebhookReplayAttempt"("status", "startedAt");
