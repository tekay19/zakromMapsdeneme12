-- CreateTable
CREATE TABLE "DeepQueryIndex" (
    "id" TEXT NOT NULL,
    "queryKey" TEXT NOT NULL,
    "normalizedCity" TEXT NOT NULL,
    "normalizedKeyword" TEXT NOT NULL,
    "placeIds" JSONB NOT NULL,
    "count" INTEGER NOT NULL,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "DeepQueryIndex_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "DeepQueryIndex_queryKey_key" ON "DeepQueryIndex"("queryKey");

-- CreateIndex
CREATE INDEX "DeepQueryIndex_normalizedCity_normalizedKeyword_idx" ON "DeepQueryIndex"("normalizedCity", "normalizedKeyword");

-- CreateIndex
CREATE INDEX "DeepQueryIndex_expiresAt_idx" ON "DeepQueryIndex"("expiresAt");
