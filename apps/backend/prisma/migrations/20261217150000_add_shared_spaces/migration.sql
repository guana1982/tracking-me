-- Shared spaces ("Condivisi"): folders, notes and todo lists shared with invited Google accounts. Additive only.

-- CreateTable
CREATE TABLE "shared_spaces" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "ownerUserId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "shared_spaces_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "shared_space_members" (
    "id" TEXT NOT NULL,
    "spaceId" TEXT NOT NULL,
    "displayName" TEXT NOT NULL,
    "email" TEXT,
    "userId" TEXT,
    "invitedByUserId" TEXT,
    "lastSeenAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "shared_space_members_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "shared_space_nodes" (
    "id" TEXT NOT NULL,
    "spaceId" TEXT NOT NULL,
    "parentId" TEXT,
    "type" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "content" TEXT,
    "version" INTEGER NOT NULL DEFAULT 1,
    "createdByUserId" TEXT,
    "updatedByUserId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "shared_space_nodes_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "shared_space_todo_items" (
    "id" TEXT NOT NULL,
    "nodeId" TEXT NOT NULL,
    "text" TEXT NOT NULL,
    "done" BOOLEAN NOT NULL DEFAULT false,
    "position" INTEGER NOT NULL,
    "doneByUserId" TEXT,
    "doneAt" TIMESTAMP(3),
    "createdByUserId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "shared_space_todo_items_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "shared_spaces_ownerUserId_idx" ON "shared_spaces"("ownerUserId");

-- CreateIndex
CREATE INDEX "shared_space_members_email_idx" ON "shared_space_members"("email");

-- CreateIndex
CREATE INDEX "shared_space_members_userId_idx" ON "shared_space_members"("userId");

-- CreateIndex
CREATE UNIQUE INDEX "shared_space_members_spaceId_email_key" ON "shared_space_members"("spaceId", "email");

-- CreateIndex
CREATE UNIQUE INDEX "shared_space_members_spaceId_userId_key" ON "shared_space_members"("spaceId", "userId");

-- CreateIndex
CREATE INDEX "shared_space_nodes_spaceId_parentId_idx" ON "shared_space_nodes"("spaceId", "parentId");

-- CreateIndex
CREATE INDEX "shared_space_nodes_parentId_idx" ON "shared_space_nodes"("parentId");

-- CreateIndex
CREATE INDEX "shared_space_todo_items_nodeId_position_idx" ON "shared_space_todo_items"("nodeId", "position");

-- AddForeignKey
ALTER TABLE "shared_spaces" ADD CONSTRAINT "shared_spaces_ownerUserId_fkey" FOREIGN KEY ("ownerUserId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "shared_space_members" ADD CONSTRAINT "shared_space_members_spaceId_fkey" FOREIGN KEY ("spaceId") REFERENCES "shared_spaces"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "shared_space_members" ADD CONSTRAINT "shared_space_members_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "shared_space_nodes" ADD CONSTRAINT "shared_space_nodes_spaceId_fkey" FOREIGN KEY ("spaceId") REFERENCES "shared_spaces"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "shared_space_nodes" ADD CONSTRAINT "shared_space_nodes_parentId_fkey" FOREIGN KEY ("parentId") REFERENCES "shared_space_nodes"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "shared_space_todo_items" ADD CONSTRAINT "shared_space_todo_items_nodeId_fkey" FOREIGN KEY ("nodeId") REFERENCES "shared_space_nodes"("id") ON DELETE CASCADE ON UPDATE CASCADE;

