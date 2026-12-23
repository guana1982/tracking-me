import type { HomeMonitorDevice } from '@prisma/client';
import {
  HOME_DEVICE_ROLES,
  type HomeDeviceRole,
  type HomeEnergyDTO,
  type HomePlugReport,
  type UpdateHomePlugDTO,
} from '@budget/shared';
import { AppError } from '../lib/error-handler.js';
import { isMailConfigured, sendMail } from '../lib/mailer.js';
import { prisma } from '../lib/prisma.js';
import { HOME_PLUG_HOLD_MS, outageStats } from './home-monitor-logic.js';
import { buildHomeMonthlyEmail } from './home-monitor-mail.js';
import { daysOfMonth, energySince, romeTime, shiftMonth, spreadOverHours } from './home-plug-logic.js';

/** A command nobody confirmed by then is dropped: it must not fire hours later, when the line is back */
const COMMAND_TTL_MS = 90_000;
/** A working plug reports about every 25 seconds */
const REACHABLE_MS = 75_000;
const DAY_MS = 86_400_000;
/** Nobody wants the report of a month ago because the mail was not set up */
const REPORT_LAST_DAY = 7;
const REPORT_FROM_HOUR = 8;

type CommandFields = Pick<HomeMonitorDevice, 'wantedOn' | 'wantedAt'>;

/** The state asked for and not confirmed yet, null when there is none or it is too old */
export function pendingCommand(device: CommandFields, now: Date): boolean | null {
  if (device.wantedOn === null || !device.wantedAt) return null;
  return now.getTime() - device.wantedAt.getTime() < COMMAND_TTL_MS ? device.wantedOn : null;
}

/** Relay, meter and commands of the plugs; whether they are alive is home-monitor.service's job */
class HomePlugService {
  private waiting = new Map<string, Set<() => void>>();
  private closing = false;

  // --- The plug's side ----------------------------------------------------------

  async recordReport(deviceId: string, report: HomePlugReport): Promise<void> {
    const device = await prisma.homeMonitorDevice.findUnique({ where: { id: deviceId } });
    if (!device) return;
    const now = new Date();
    await prisma.homeMonitorDevice.update({
      where: { id: deviceId },
      data: {
        powerW: report.w,
        ...(report.on !== null ? { isOn: report.on } : {}),
        // Done as asked, or too late to be done
        ...(device.wantedOn !== null && (report.on === device.wantedOn || pendingCommand(device, now) === null)
          ? { wantedOn: null, wantedAt: null }
          : {}),
      },
    });
    if (report.wh !== null) await this.recordEnergy(device, report.wh, now);
  }

  private async recordEnergy(device: HomeMonitorDevice, counterWh: number, now: Date): Promise<void> {
    const last = device.counterWh !== null && device.counterAt ? { wh: device.counterWh, at: device.counterAt } : null;
    const parts = last ? spreadOverHours(energySince(last, counterWh, now), last.at, now) : [];
    await prisma.$transaction(async (tx) => {
      // Only the request that still finds the old counter adds the difference
      const claimed = await tx.homeMonitorDevice.updateMany({
        where: { id: device.id, counterWh: device.counterWh, counterAt: device.counterAt },
        data: { counterWh, counterAt: now },
      });
      if (claimed.count === 0) return;
      for (const { hour, wh } of parts) {
        await tx.homePlugEnergy.upsert({
          where: { deviceId_hour: { deviceId: device.id, hour } },
          create: { deviceId: device.id, hour, wh },
          update: { wh: { increment: wh } },
        });
      }
    });
  }

  /** Holds the plug's request until there is something to do, or for HOME_PLUG_HOLD_MS */
  async waitForCommand(deviceId: string, holdMs = HOME_PLUG_HOLD_MS): Promise<boolean | null> {
    // Listening starts before the look at the database, so a command in between is not missed
    let wake = () => {};
    const woken = new Promise<void>((resolve) => {
      wake = resolve;
    });
    const waiters = this.waiting.get(deviceId) ?? new Set();
    this.waiting.set(deviceId, waiters.add(wake));
    const timer = setTimeout(wake, holdMs);
    try {
      const already = await this.readCommand(deviceId);
      if (already !== null || this.closing) return already;
      await woken;
      return this.closing ? null : await this.readCommand(deviceId);
    } finally {
      clearTimeout(timer);
      waiters.delete(wake);
      if (waiters.size === 0 && this.waiting.get(deviceId) === waiters) this.waiting.delete(deviceId);
    }
  }

  private async readCommand(deviceId: string): Promise<boolean | null> {
    const device = await prisma.homeMonitorDevice.findUnique({
      where: { id: deviceId },
      select: { wantedOn: true, wantedAt: true },
    });
    return device ? pendingCommand(device, new Date()) : null;
  }

  /** On shutdown: answers the held requests, or the server would wait for them */
  releaseAll(): void {
    this.closing = true;
    for (const waiters of this.waiting.values()) for (const wake of waiters) wake();
  }

  // --- The page's side ----------------------------------------------------------

  private async ownPlug(userId: string, role: HomeDeviceRole): Promise<HomeMonitorDevice> {
    const device = await prisma.homeMonitorDevice.findFirst({ where: { role, monitor: { userId } } });
    if (!device) throw new AppError('Presa non trovata', 404, 'NOT_FOUND');
    return device;
  }

  async update(userId: string, role: HomeDeviceRole, { alwaysOn }: UpdateHomePlugDTO): Promise<void> {
    const device = await this.ownPlug(userId, role);
    await prisma.homeMonitorDevice.update({
      where: { id: device.id },
      // Protecting it also calls off a switch-off still on its way
      data: { alwaysOn, ...(alwaysOn && device.wantedOn === false ? { wantedOn: null, wantedAt: null } : {}) },
    });
  }

  async switch(userId: string, role: HomeDeviceRole, on: boolean): Promise<void> {
    const device = await this.ownPlug(userId, role);
    const now = new Date();
    if (!on && device.alwaysOn) {
      throw new AppError('Questa presa è protetta: togli prima “Sempre accesa”', 409, 'PLUG_PROTECTED');
    }
    if (device.isOn === null || !device.lastSeenAt || now.getTime() - device.lastSeenAt.getTime() > REACHABLE_MS) {
      throw new AppError('La presa non risponde: riprova quando è di nuovo collegata', 409, 'PLUG_OFFLINE');
    }
    await prisma.homeMonitorDevice.update({ where: { id: device.id }, data: { wantedOn: on, wantedAt: now } });
    this.waiting.get(device.id)?.forEach((wake) => wake());
  }

  async energy(userId: string, month: string): Promise<HomeEnergyDTO> {
    const monitor = await prisma.homeMonitor.findUnique({ where: { userId }, include: { devices: true } });
    const days = daysOfMonth(month);
    const previous = shiftMonth(month, -1);
    const deviceIds = monitor?.devices.map((d) => d.id) ?? [];
    const [rows, first] = await Promise.all([
      prisma.homePlugEnergy.findMany({
        where: {
          deviceId: { in: deviceIds },
          // A day wider on both sides: the months are Italy's, the hours are UTC
          hour: {
            gte: new Date(Date.parse(`${previous}-01T00:00:00Z`) - DAY_MS),
            lt: new Date(Date.parse(`${shiftMonth(month, 1)}-01T00:00:00Z`) + DAY_MS),
          },
        },
      }),
      prisma.homePlugEnergy.findFirst({ where: { deviceId: { in: deviceIds } }, orderBy: { hour: 'asc' } }),
    ]);
    const kwhPrice = monitor?.kwhPrice ?? 0;
    const byDevice = new Map(deviceIds.map((id) => [id, new Map<string, number>()]));
    let previousKwh = 0;
    for (const row of rows) {
      const { day } = romeTime(row.hour);
      if (day.startsWith(previous)) previousKwh += row.wh / 1000;
      const perDay = byDevice.get(row.deviceId)!;
      perDay.set(day, (perDay.get(day) ?? 0) + row.wh / 1000);
    }
    const plugs = HOME_DEVICE_ROLES.flatMap((role) => {
      const device = monitor?.devices.find((d) => d.role === role);
      if (!device) return [];
      const dailyKwh = days.map((day) => byDevice.get(device.id)!.get(day) ?? 0);
      const kwh = dailyKwh.reduce((sum, v) => sum + v, 0);
      return [{ role, kwh, cost: kwh * kwhPrice, dailyKwh }];
    });
    const totalKwh = plugs.reduce((sum, p) => sum + p.kwh, 0);
    return {
      month,
      days,
      plugs,
      totalKwh,
      totalCost: totalKwh * kwhPrice,
      previousKwh,
      previousCost: previousKwh * kwhPrice,
      kwhPrice,
      firstMonth: first ? romeTime(first.hour).day.slice(0, 7) : null,
    };
  }

  // --- Monthly email ------------------------------------------------------------

  /** Called at every check; sends once, in the first days of the month */
  async sendMonthlyReport(monitorId: string, now = new Date()): Promise<void> {
    const { day, hour } = romeTime(now);
    if (Number(day.slice(8)) > REPORT_LAST_DAY || hour < REPORT_FROM_HOUR || !isMailConfigured()) return;
    const month = shiftMonth(day.slice(0, 7), -1);
    const monitor = await prisma.homeMonitor.findUnique({ where: { id: monitorId }, include: { user: true } });
    if (!monitor?.monthlyReport || monitor.lastReportMonth === month) return;
    const energy = await this.energy(monitor.userId, month);
    if (energy.totalKwh <= 0) return;

    // Claimed before sending, so two servers during a deploy do not both send it
    const claimed = await prisma.homeMonitor.updateMany({
      where: { id: monitorId, lastReportMonth: monitor.lastReportMonth },
      data: { lastReportMonth: month },
    });
    if (claimed.count === 0) return;

    const from = romeMidnight(`${month}-01`);
    const to = romeMidnight(`${day.slice(0, 7)}-01`);
    const outages = await prisma.homeOutage.findMany({
      where: { monitorId, startedAt: { lt: to }, OR: [{ endedAt: null }, { endedAt: { gt: from } }] },
    });
    const statsOf = (kind: string) =>
      outageStats(
        outages
          .filter((o) => o.kind === kind)
          .map((o) => ({ startedAt: o.startedAt, endedAt: o.endedAt && o.endedAt < to ? o.endedAt : to })),
        from,
        to
      );
    const result = await sendMail({
      to: monitor.user.email,
      fromName: 'Tracking Me',
      ...buildHomeMonthlyEmail({
        homeName: monitor.name,
        energy,
        outages: { power: statsOf('POWER'), internet: statsOf('INTERNET') },
        link: `${(process.env.FRONTEND_URL || 'http://localhost:5173').replace(/\/+$/, '')}/casa`,
      }),
    });
    if (result.status !== 'SENT') {
      await prisma.homeMonitor.update({
        where: { id: monitorId },
        data: { lastReportMonth: monitor.lastReportMonth },
      });
    }
  }
}

/** The instant a day begins in Italy, one or two hours before UTC's midnight */
function romeMidnight(day: string): Date {
  const utc = Date.parse(`${day}T00:00:00Z`);
  const twoBefore = new Date(utc - 2 * 3_600_000);
  return romeTime(twoBefore).day === day ? twoBefore : new Date(utc - 3_600_000);
}

export const homePlugService = new HomePlugService();
