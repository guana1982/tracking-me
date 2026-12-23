-- Tricount: receipt photo attached to a shared expense. Additive only.

-- CreateTable
CREATE TABLE "tricount_receipts" (
    "id" TEXT NOT NULL,
    "entryId" TEXT NOT NULL,
    "mimeType" TEXT NOT NULL,
    "sizeBytes" INTEGER NOT NULL,
    "data" BYTEA NOT NULL,
    "uploadedByUserId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "tricount_receipts_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "tricount_receipts_entryId_key" ON "tricount_receipts"("entryId");

-- AddForeignKey
ALTER TABLE "tricount_receipts" ADD CONSTRAINT "tricount_receipts_entryId_fkey" FOREIGN KEY ("entryId") REFERENCES "tricount_entries"("id") ON DELETE CASCADE ON UPDATE CASCADE;
