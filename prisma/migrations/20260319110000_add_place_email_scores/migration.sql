-- Add missing JSON scores field used by search persistence and unlock flows.
ALTER TABLE "Place"
ADD COLUMN IF NOT EXISTS "emailScores" JSONB;
