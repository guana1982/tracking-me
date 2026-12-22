-- Power and internet at home: plugs that ping, outages, alert contacts. Additive only.

-- CreateTable
CREATE TABLE "home_monitors" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "name" TEXT NOT NULL DEFAULT 'Casa',
    "offlineAfterMinutes" INTEGER NOT NULL DEFAULT 3,
    "alertsPaused" BOOLEAN NOT NULL DEFAULT false,
    "notifyPower" BOOLEAN NOT NULL DEFAULT true,
    "notifyInternet" BOOLEAN NOT NULL DEFAULT true,
    "power" TEXT NOT NULL DEFAULT 'UNKNOWN',
    "internet" TEXT NOT NULL DEFAULT 'UNKNOWN',
    "powerSince" TIMESTAMP(3),
    "internetSince" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "home_monitors_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "home_monitor_devices" (
    "id" TEXT NOT NULL,
    "monitorId" TEXT NOT NULL,
    "role" TEXT NOT NULL,
    "token" TEXT NOT NULL,
    "firstSeenAt" TIMESTAMP(3),
    "lastSeenAt" TIMESTAMP(3),
    "aliveSince" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "home_monitor_devices_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "home_monitor_contacts" (
    "id" TEXT NOT NULL,
    "monitorId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "email" TEXT,
    "phone" TEXT,
    "notifyPower" BOOLEAN NOT NULL DEFAULT true,
    "notifyInternet" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "home_monitor_contacts_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "home_outages" (
    "id" TEXT NOT NULL,
    "monitorId" TEXT NOT NULL,
    "kind" TEXT NOT NULL,
    "startedAt" TIMESTAMP(3) NOT NULL,
    "endedAt" TIMESTAMP(3),
    "alertSentAt" TIMESTAMP(3),
    "recoverySentAt" TIMESTAMP(3),
    "note" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "home_outages_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "home_monitors_userId_key" ON "home_monitors"("userId");

-- CreateIndex
CREATE UNIQUE INDEX "home_monitor_devices_token_key" ON "home_monitor_devices"("token");

-- CreateIndex
CREATE UNIQUE INDEX "home_monitor_devices_monitorId_role_key" ON "home_monitor_devices"("monitorId", "role");

-- CreateIndex
CREATE INDEX "home_monitor_contacts_monitorId_idx" ON "home_monitor_contacts"("monitorId");

-- CreateIndex
CREATE INDEX "home_outages_monitorId_startedAt_idx" ON "home_outages"("monitorId", "startedAt");

-- CreateIndex
CREATE INDEX "home_outages_monitorId_endedAt_idx" ON "home_outages"("monitorId", "endedAt");

-- AddForeignKey
ALTER TABLE "home_monitors" ADD CONSTRAINT "home_monitors_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "home_monitor_devices" ADD CONSTRAINT "home_monitor_devices_monitorId_fkey" FOREIGN KEY ("monitorId") REFERENCES "home_monitors"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "home_monitor_contacts" ADD CONSTRAINT "home_monitor_contacts_monitorId_fkey" FOREIGN KEY ("monitorId") REFERENCES "home_monitors"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "home_outages" ADD CONSTRAINT "home_outages_monitorId_fkey" FOREIGN KEY ("monitorId") REFERENCES "home_monitors"("id") ON DELETE CASCADE ON UPDATE CASCADE;

