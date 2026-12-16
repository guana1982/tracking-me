-- Personal iCal subscription link per calendar member. Additive only.

-- AlterTable
ALTER TABLE "shared_calendar_members" ADD COLUMN "feedToken" TEXT;

-- CreateIndex
CREATE UNIQUE INDEX "shared_calendar_members_feedToken_key" ON "shared_calendar_members"("feedToken");
