-- Tricount: unequal splits (by shares or percentages). Additive only.

-- AlterTable
ALTER TABLE "tricount_entries" ADD COLUMN     "splitMode" TEXT NOT NULL DEFAULT 'EQUAL';

-- AlterTable
ALTER TABLE "tricount_shares" ADD COLUMN     "weight" DOUBLE PRECISION;

-- Existing entries whose shares are not an equal split were entered as exact amounts
UPDATE "tricount_entries" e SET "splitMode" = 'AMOUNTS'
WHERE e."kind" = 'EXPENSE'
  AND (SELECT MAX(s."amount") - MIN(s."amount") FROM "tricount_shares" s WHERE s."entryId" = e."id") > 0.011;
