-- Tricount: free-text note shared by every member of a group. Additive only.

-- AlterTable
ALTER TABLE "tricount_groups" ADD COLUMN     "note" TEXT,
ADD COLUMN     "noteUpdatedAt" TIMESTAMP(3),
ADD COLUMN     "noteUpdatedByUserId" TEXT;
