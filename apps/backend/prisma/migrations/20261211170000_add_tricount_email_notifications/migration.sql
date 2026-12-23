-- Tricount: email the other members when someone adds an expense or a reimbursement. Additive only.

-- AlterTable
ALTER TABLE "tricount_members" ADD COLUMN     "emailNotifications" BOOLEAN NOT NULL DEFAULT true;
