-- Shared calendars: month calendars shared with invited Google accounts. Additive only.

-- CreateTable
CREATE TABLE "shared_calendars" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "ownerUserId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "shared_calendars_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "shared_calendar_members" (
    "id" TEXT NOT NULL,
    "calendarId" TEXT NOT NULL,
    "displayName" TEXT NOT NULL,
    "email" TEXT,
    "userId" TEXT,
    "invitedByUserId" TEXT,
    "emailNotifications" BOOLEAN NOT NULL DEFAULT true,
    "lastSeenAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "shared_calendar_members_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "shared_calendar_events" (
    "id" TEXT NOT NULL,
    "calendarId" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "date" DATE NOT NULL,
    "endDate" DATE,
    "startTime" TEXT,
    "endTime" TEXT,
    "color" TEXT NOT NULL DEFAULT 'blue',
    "notes" TEXT,
    "createdByUserId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "shared_calendar_events_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "shared_calendars_ownerUserId_idx" ON "shared_calendars"("ownerUserId");

-- CreateIndex
CREATE INDEX "shared_calendar_members_email_idx" ON "shared_calendar_members"("email");

-- CreateIndex
CREATE INDEX "shared_calendar_members_userId_idx" ON "shared_calendar_members"("userId");

-- CreateIndex
CREATE UNIQUE INDEX "shared_calendar_members_calendarId_email_key" ON "shared_calendar_members"("calendarId", "email");

-- CreateIndex
CREATE UNIQUE INDEX "shared_calendar_members_calendarId_userId_key" ON "shared_calendar_members"("calendarId", "userId");

-- CreateIndex
CREATE INDEX "shared_calendar_events_calendarId_date_idx" ON "shared_calendar_events"("calendarId", "date");

-- AddForeignKey
ALTER TABLE "shared_calendars" ADD CONSTRAINT "shared_calendars_ownerUserId_fkey" FOREIGN KEY ("ownerUserId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "shared_calendar_members" ADD CONSTRAINT "shared_calendar_members_calendarId_fkey" FOREIGN KEY ("calendarId") REFERENCES "shared_calendars"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "shared_calendar_members" ADD CONSTRAINT "shared_calendar_members_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "shared_calendar_events" ADD CONSTRAINT "shared_calendar_events_calendarId_fkey" FOREIGN KEY ("calendarId") REFERENCES "shared_calendars"("id") ON DELETE CASCADE ON UPDATE CASCADE;

