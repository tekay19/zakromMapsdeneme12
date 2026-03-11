-- CreateEnum
CREATE TYPE "SearchReportStatus" AS ENUM ('READY', 'SOURCE_EXPIRED', 'FAILED');

-- CreateTable
CREATE TABLE "SearchReport" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "searchHistoryId" TEXT NOT NULL,
    "status" "SearchReportStatus" NOT NULL DEFAULT 'READY',
    "reportVersion" INTEGER NOT NULL DEFAULT 1,
    "snapshot" JSONB,
    "errorReason" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "SearchReport_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "SearchReport_searchHistoryId_key" ON "SearchReport"("searchHistoryId");

-- CreateIndex
CREATE INDEX "SearchReport_userId_createdAt_idx" ON "SearchReport"("userId", "createdAt");

-- AddForeignKey
ALTER TABLE "SearchReport" ADD CONSTRAINT "SearchReport_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SearchReport" ADD CONSTRAINT "SearchReport_searchHistoryId_fkey" FOREIGN KEY ("searchHistoryId") REFERENCES "SearchHistory"("id") ON DELETE CASCADE ON UPDATE CASCADE;
