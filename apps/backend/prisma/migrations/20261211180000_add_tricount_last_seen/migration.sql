-- Tricount: in-app bell. Entries added by others after lastSeenAt are unread. Additive only;
-- existing members start from now, so nothing already in a group shows up as news.

-- AlterTable
ALTER TABLE "tricount_members" ADD COLUMN     "lastSeenAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP;
