-- CreateIndex
CREATE INDEX IF NOT EXISTS "Place_website_idx" ON "Place"("website");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "Place_scrapeStatus_scrapeLastAttemptAt_idx" ON "Place"("scrapeStatus", "scrapeLastAttemptAt");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "Lead_userId_updatedAt_idx" ON "Lead"("userId", "updatedAt");
