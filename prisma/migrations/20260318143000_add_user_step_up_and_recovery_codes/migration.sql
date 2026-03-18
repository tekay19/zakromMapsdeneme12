DO $$
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'TwoFactorTokenPurpose') THEN
        CREATE TYPE "TwoFactorTokenPurpose" AS ENUM ('LOGIN', 'STEP_UP');
    END IF;
END $$;

ALTER TABLE "TwoFactorToken"
ADD COLUMN IF NOT EXISTS "purpose" "TwoFactorTokenPurpose" NOT NULL DEFAULT 'LOGIN';

ALTER TABLE "TwoFactorToken"
DROP CONSTRAINT IF EXISTS "TwoFactorToken_userId_tokenHash_key";

CREATE UNIQUE INDEX IF NOT EXISTS "TwoFactorToken_userId_tokenHash_purpose_key"
ON "TwoFactorToken"("userId", "tokenHash", "purpose");

DROP INDEX IF EXISTS "TwoFactorToken_userId_idx";
CREATE INDEX IF NOT EXISTS "TwoFactorToken_userId_purpose_idx"
ON "TwoFactorToken"("userId", "purpose");

CREATE TABLE IF NOT EXISTS "TwoFactorRecoveryCode" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "codeHash" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "usedAt" TIMESTAMP(3),
    CONSTRAINT "TwoFactorRecoveryCode_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "TwoFactorRecoveryCode_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE UNIQUE INDEX IF NOT EXISTS "TwoFactorRecoveryCode_userId_codeHash_key"
ON "TwoFactorRecoveryCode"("userId", "codeHash");

CREATE INDEX IF NOT EXISTS "TwoFactorRecoveryCode_userId_usedAt_idx"
ON "TwoFactorRecoveryCode"("userId", "usedAt");

CREATE TABLE IF NOT EXISTS "UserStepUpSession" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "method" TEXT NOT NULL,
    "lastAction" TEXT NOT NULL,
    "sessionNonce" UUID NOT NULL,
    "verifiedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "UserStepUpSession_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "UserStepUpSession_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE INDEX IF NOT EXISTS "UserStepUpSession_userId_expiresAt_idx"
ON "UserStepUpSession"("userId", "expiresAt");

CREATE INDEX IF NOT EXISTS "UserStepUpSession_sessionNonce_expiresAt_idx"
ON "UserStepUpSession"("sessionNonce", "expiresAt");
