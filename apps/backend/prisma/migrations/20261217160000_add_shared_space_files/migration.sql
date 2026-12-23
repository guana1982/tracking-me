-- Files uploaded to shared spaces ("Condivisi"), bytes in Postgres. Additive only.

-- CreateTable
CREATE TABLE "shared_space_files" (
    "id" TEXT NOT NULL,
    "nodeId" TEXT NOT NULL,
    "spaceId" TEXT NOT NULL,
    "fileName" TEXT NOT NULL,
    "mimeType" TEXT NOT NULL,
    "sizeBytes" INTEGER NOT NULL,
    "data" BYTEA NOT NULL,
    "uploadedByUserId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "shared_space_files_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "shared_space_files_nodeId_key" ON "shared_space_files"("nodeId");

-- CreateIndex
CREATE INDEX "shared_space_files_spaceId_idx" ON "shared_space_files"("spaceId");

-- AddForeignKey
ALTER TABLE "shared_space_files" ADD CONSTRAINT "shared_space_files_nodeId_fkey" FOREIGN KEY ("nodeId") REFERENCES "shared_space_nodes"("id") ON DELETE CASCADE ON UPDATE CASCADE;

