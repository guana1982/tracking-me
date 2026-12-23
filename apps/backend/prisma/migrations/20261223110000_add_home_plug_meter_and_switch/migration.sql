-- Plugs of the Casa page: relay, meter, commands, UPS flag and monthly report. Additive only.

-- AlterTable
ALTER TABLE "home_monitors" ADD COLUMN     "hasUps" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "kwhPrice" DOUBLE PRECISION NOT NULL DEFAULT 0.25,
ADD COLUMN     "lastReportMonth" TEXT,
ADD COLUMN     "monthlyReport" BOOLEAN NOT NULL DEFAULT true;

-- AlterTable
ALTER TABLE "home_monitor_devices" ADD COLUMN     "alwaysOn" BOOLEAN NOT NULL DEFAULT true,
ADD COLUMN     "counterAt" TIMESTAMP(3),
ADD COLUMN     "counterWh" DOUBLE PRECISION,
ADD COLUMN     "isOn" BOOLEAN,
ADD COLUMN     "powerW" DOUBLE PRECISION,
ADD COLUMN     "wantedAt" TIMESTAMP(3),
ADD COLUMN     "wantedOn" BOOLEAN;

-- CreateTable
CREATE TABLE "home_plug_energy" (
    "id" TEXT NOT NULL,
    "deviceId" TEXT NOT NULL,
    "hour" TIMESTAMP(3) NOT NULL,
    "wh" DOUBLE PRECISION NOT NULL,

    CONSTRAINT "home_plug_energy_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "home_plug_energy_deviceId_hour_key" ON "home_plug_energy"("deviceId", "hour");

-- AddForeignKey
ALTER TABLE "home_plug_energy" ADD CONSTRAINT "home_plug_energy_deviceId_fkey" FOREIGN KEY ("deviceId") REFERENCES "home_monitor_devices"("id") ON DELETE CASCADE ON UPDATE CASCADE;

