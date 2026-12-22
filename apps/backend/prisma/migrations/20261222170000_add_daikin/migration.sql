-- Daikin air conditioners via the Onecta cloud API. Additive only.

-- CreateTable
CREATE TABLE "daikin_accounts" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "accessToken" TEXT NOT NULL,
    "refreshToken" TEXT NOT NULL,
    "tokenExpiresAt" TIMESTAMP(3) NOT NULL,
    "needsReconnect" BOOLEAN NOT NULL DEFAULT false,
    "lastReadAt" TIMESTAMP(3),
    "lastAttemptAt" TIMESTAMP(3),
    "lastError" TEXT,
    "callsLeftToday" INTEGER,
    "callsCountedAt" TIMESTAMP(3),
    "blockedUntil" TIMESTAMP(3),
    "leftOnAlertHours" INTEGER DEFAULT 6,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "daikin_accounts_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "daikin_units" (
    "id" TEXT NOT NULL,
    "accountId" TEXT NOT NULL,
    "deviceId" TEXT NOT NULL,
    "raw" JSONB NOT NULL,
    "onSince" TIMESTAMP(3),
    "alertSentAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "daikin_units_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "daikin_accounts_userId_key" ON "daikin_accounts"("userId");

-- CreateIndex
CREATE UNIQUE INDEX "daikin_units_accountId_deviceId_key" ON "daikin_units"("accountId", "deviceId");

-- AddForeignKey
ALTER TABLE "daikin_accounts" ADD CONSTRAINT "daikin_accounts_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "daikin_units" ADD CONSTRAINT "daikin_units_accountId_fkey" FOREIGN KEY ("accountId") REFERENCES "daikin_accounts"("id") ON DELETE CASCADE ON UPDATE CASCADE;
