-- CreateTable
CREATE TABLE "ApiKey" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "keyHash" TEXT NOT NULL,
    "fingerprint" TEXT NOT NULL,
    "scopes" TEXT[] DEFAULT ARRAY['search:read']::TEXT[],
    "rateLimitPerMin" INTEGER NOT NULL DEFAULT 1000,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "lastUsedAt" TIMESTAMP(3),
    "revokedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ApiKey_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "ApiKey_keyHash_key" ON "ApiKey"("keyHash");
CREATE INDEX "ApiKey_userId_revokedAt_expiresAt_idx" ON "ApiKey"("userId", "revokedAt", "expiresAt");
CREATE INDEX "ApiKey_expiresAt_idx" ON "ApiKey"("expiresAt");

-- AddForeignKey
ALTER TABLE "ApiKey"
ADD CONSTRAINT "ApiKey_userId_fkey"
FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Audit log enrichment fields
ALTER TABLE "AuditLog" ADD COLUMN IF NOT EXISTS "requestId" TEXT;
ALTER TABLE "AuditLog" ADD COLUMN IF NOT EXISTS "apiKeyFingerprint" TEXT;
ALTER TABLE "AuditLog" ADD COLUMN IF NOT EXISTS "riskScore" INTEGER;
ALTER TABLE "AuditLog" ADD COLUMN IF NOT EXISTS "route" TEXT;

CREATE INDEX IF NOT EXISTS "AuditLog_requestId_idx" ON "AuditLog"("requestId");

-- Backfill legacy User.apiKeyHash into ApiKey table only when the legacy column exists.
-- Fingerprint cannot be reconstructed from hash, so mark as "legacy".
DO $$
BEGIN
  IF EXISTS (
    SELECT 1
    FROM information_schema.columns
    WHERE table_schema = 'public'
      AND table_name = 'User'
      AND column_name = 'apiKeyHash'
  ) THEN
    INSERT INTO "ApiKey" (
      "id",
      "userId",
      "keyHash",
      "fingerprint",
      "scopes",
      "rateLimitPerMin",
      "expiresAt",
      "createdAt",
      "updatedAt"
    )
    SELECT
      'legacy_' || substr(md5(random()::text || clock_timestamp()::text || "id"), 1, 24) AS "id",
      "id" AS "userId",
      "apiKeyHash" AS "keyHash",
      'legacy' AS "fingerprint",
      ARRAY['search:read']::TEXT[] AS "scopes",
      1000 AS "rateLimitPerMin",
      (CURRENT_TIMESTAMP + INTERVAL '3650 days')::timestamp AS "expiresAt",
      CURRENT_TIMESTAMP AS "createdAt",
      CURRENT_TIMESTAMP AS "updatedAt"
    FROM "User"
    WHERE "apiKeyHash" IS NOT NULL
    ON CONFLICT ("keyHash") DO NOTHING;
  END IF;
END $$;
