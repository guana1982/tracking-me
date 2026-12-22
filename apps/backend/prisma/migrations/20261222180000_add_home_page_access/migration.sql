-- Share the Casa page with a contact's Google account. Additive only.

-- AlterTable
ALTER TABLE "home_monitor_contacts" ADD COLUMN "pageAccess" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN "canControlAc" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN "invitedAt" TIMESTAMP(3);

-- CreateIndex
CREATE INDEX "home_monitor_contacts_email_idx" ON "home_monitor_contacts"("email");
