-- Tricount: shared expense groups. Additive only; expenses gains a nullable link to its Tricount source.

-- AlterTable
ALTER TABLE "expenses" ADD COLUMN     "tricountEntryId" TEXT;

-- CreateTable
CREATE TABLE "tricount_groups" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "ownerUserId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "tricount_groups_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "tricount_members" (
    "id" TEXT NOT NULL,
    "groupId" TEXT NOT NULL,
    "displayName" TEXT NOT NULL,
    "email" TEXT,
    "userId" TEXT,
    "syncToDashboard" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "tricount_members_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "tricount_entries" (
    "id" TEXT NOT NULL,
    "groupId" TEXT NOT NULL,
    "kind" TEXT NOT NULL DEFAULT 'EXPENSE',
    "label" TEXT NOT NULL,
    "amount" DOUBLE PRECISION NOT NULL,
    "date" DATE NOT NULL,
    "paidByMemberId" TEXT NOT NULL,
    "category" "Category" NOT NULL DEFAULT 'NEEDS',
    "notes" TEXT,
    "createdByUserId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "tricount_entries_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "tricount_shares" (
    "id" TEXT NOT NULL,
    "entryId" TEXT NOT NULL,
    "memberId" TEXT NOT NULL,
    "amount" DOUBLE PRECISION NOT NULL,

    CONSTRAINT "tricount_shares_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "tricount_groups_ownerUserId_idx" ON "tricount_groups"("ownerUserId");

-- CreateIndex
CREATE INDEX "tricount_members_email_idx" ON "tricount_members"("email");

-- CreateIndex
CREATE INDEX "tricount_members_userId_idx" ON "tricount_members"("userId");

-- CreateIndex
CREATE UNIQUE INDEX "tricount_members_groupId_email_key" ON "tricount_members"("groupId", "email");

-- CreateIndex
CREATE UNIQUE INDEX "tricount_members_groupId_userId_key" ON "tricount_members"("groupId", "userId");

-- CreateIndex
CREATE INDEX "tricount_entries_groupId_date_idx" ON "tricount_entries"("groupId", "date");

-- CreateIndex
CREATE INDEX "tricount_shares_memberId_idx" ON "tricount_shares"("memberId");

-- CreateIndex
CREATE UNIQUE INDEX "tricount_shares_entryId_memberId_key" ON "tricount_shares"("entryId", "memberId");

-- CreateIndex
CREATE INDEX "expenses_tricountEntryId_idx" ON "expenses"("tricountEntryId");

-- AddForeignKey
ALTER TABLE "expenses" ADD CONSTRAINT "expenses_tricountEntryId_fkey" FOREIGN KEY ("tricountEntryId") REFERENCES "tricount_entries"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "tricount_groups" ADD CONSTRAINT "tricount_groups_ownerUserId_fkey" FOREIGN KEY ("ownerUserId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "tricount_members" ADD CONSTRAINT "tricount_members_groupId_fkey" FOREIGN KEY ("groupId") REFERENCES "tricount_groups"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "tricount_members" ADD CONSTRAINT "tricount_members_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "tricount_entries" ADD CONSTRAINT "tricount_entries_groupId_fkey" FOREIGN KEY ("groupId") REFERENCES "tricount_groups"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "tricount_entries" ADD CONSTRAINT "tricount_entries_paidByMemberId_fkey" FOREIGN KEY ("paidByMemberId") REFERENCES "tricount_members"("id") ON DELETE NO ACTION ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "tricount_shares" ADD CONSTRAINT "tricount_shares_entryId_fkey" FOREIGN KEY ("entryId") REFERENCES "tricount_entries"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "tricount_shares" ADD CONSTRAINT "tricount_shares_memberId_fkey" FOREIGN KEY ("memberId") REFERENCES "tricount_members"("id") ON DELETE NO ACTION ON UPDATE CASCADE;

