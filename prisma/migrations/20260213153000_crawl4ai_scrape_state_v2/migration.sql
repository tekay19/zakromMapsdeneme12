-- Add richer scrape lifecycle and diagnostics fields.
ALTER TABLE "Place"
ADD COLUMN "scrapeFailureCode" TEXT,
ADD COLUMN "scrapeFailureMessage" TEXT,
ADD COLUMN "scrapeAttemptCount" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN "scrapeLastAttemptAt" TIMESTAMP(3),
ADD COLUMN "scrapeCompletedAt" TIMESTAMP(3),
ADD COLUMN "scrapeDurationMs" INTEGER;

-- Normalize existing scrape statuses to canonical uppercase values.
UPDATE "Place"
SET "scrapeStatus" = UPPER(COALESCE("scrapeStatus", 'FAILED'));

UPDATE "Place"
SET "scrapeStatus" = 'FAILED'
WHERE "scrapeStatus" NOT IN ('PENDING', 'QUEUED', 'PROCESSING', 'COMPLETED', 'FAILED', 'SKIPPED');
