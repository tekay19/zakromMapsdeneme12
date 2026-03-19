-- Add missing email unlock state used by search, unlock, and export flows.
ALTER TABLE "Lead"
ADD COLUMN IF NOT EXISTS "emailUnlocked" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN IF NOT EXISTS "emailUnlockedAt" TIMESTAMP(3);
