import { randomBytes } from 'node:crypto';
import { Prisma } from '@prisma/client';
import {
  HOME_DEVICE_ROLES,
  HOME_MAX_CONTACTS,
  type HomeContactDTO,
  type HomeInternetState,
  type HomeMonitorDTO,
  type HomeOutageDTO,
  type HomeOutageHistoryDTO,
  type HomeOutageKind,
  type HomePowerState,
  type HomeTestEmailResultDTO,
  type UpdateHomeMonitorDTO,
  homeContactInputSchema,
} from '@budget/shared';
import type { z } from 'zod';
import { AppError } from '../lib/error-handler.js';
import { isMailConfigured, sendMail } from '../lib/mailer.js';
import { prisma } from '../lib/prisma.js';
import { buildShellyScript, nextAliveSince, nextHomeState, outageStats } from './home-monitor-logic.js';
import { buildHomeAlertEmail, buildHomeTestEmail } from './home-monitor-mail.js';

const CHECK_INTERVAL_MS = 30_000;
/** A failed email is retried at every check, but nobody needs yesterday's alert */
const ALERT_MAX_AGE_MS = 24 * 3_600_000;
const DAY_MS = 86_400_000;

type ContactInput = z.output<typeof homeContactInputSchema>;

const monitorInclude = {
  devices: true,
  contacts: { orderBy: { createdAt: 'asc' } },
  user: { select: { email: true } },
} satisfies Prisma.HomeMonitorInclude;
type MonitorRow = Prisma.HomeMonitorGetPayload<{ include: typeof monitorInclude }>;
type OutageRow = Prisma.HomeOutageGetPayload<object>;

const pageLink = () => `${(process.env.FRONTEND_URL || 'http://localhost:5173').replace(/\/+$/, '')}/casa`;
const iso = (date: Date | null) => date?.toISOString() ?? null;

function toOutageDTO(row: OutageRow, now: Date): HomeOutageDTO {
  return {
    id: row.id,
    kind: row.kind as HomeOutageKind,
    startedAt: row.startedAt.toISOString(),
    endedAt: iso(row.endedAt),
    durationMinutes: Math.max(0, Math.round(((row.endedAt ?? now).getTime() - row.startedAt.getTime()) / 60_000)),
    note: row.note,
    alerted: row.alertSentAt !== null,
  };
}

function toContactDTO(row: MonitorRow['contacts'][number]): HomeContactDTO {
  return {
    id: row.id,
    name: row.name,
    email: row.email,
    phone: row.phone,
    notifyPower: row.notifyPower,
    notifyInternet: row.notifyInternet,
  };
}

class HomeMonitorService {
  private timer: NodeJS.Timeout | null = null;
  private checking = false;
  private bootedAt = new Date();

  // --- Background check -----------------------------------------------------

  /** Silence makes no request, so something has to look for it */
  startChecker(): void {
    this.bootedAt = new Date();
    this.timer ??= setInterval(() => void this.checkAll(), CHECK_INTERVAL_MS);
  }

  stopChecker(): void {
    if (this.timer) clearInterval(this.timer);
    this.timer = null;
  }

  async checkAll(): Promise<void> {
    if (this.checking) return;
    this.checking = true;
    try {
      const monitors = await prisma.homeMonitor.findMany({
        where: { devices: { some: { lastSeenAt: { not: null } } } },
        select: { id: true },
      });
      for (const { id } of monitors) {
        try {
          await this.evaluate(id);
          await this.sendPendingAlerts(id);
        } catch (error) {
          console.error('Home monitor check failed:', error);
        }
      }
    } catch (error) {
      console.error('Home monitor check failed:', error);
    } finally {
      this.checking = false;
    }
  }

  /** Returns false for an unknown token */
  async recordPing(token: string): Promise<boolean> {
    const device = await prisma.homeMonitorDevice.findUnique({ where: { token } });
    if (!device) return false;
    const now = new Date();
    await prisma.homeMonitorDevice.update({
      where: { id: device.id },
      data: {
        firstSeenAt: device.firstSeenAt ?? now,
        lastSeenAt: now,
        aliveSince: nextAliveSince(device.lastSeenAt, device.aliveSince, now),
      },
    });
    // Emails are left to the checker, so the plug never waits for them
    await this.evaluate(device.monitorId);
    return true;
  }

  /** Works out the state from the last pings and opens or closes outages when it changed */
  private async evaluate(monitorId: string): Promise<void> {
    const monitor = await prisma.homeMonitor.findUnique({ where: { id: monitorId }, include: { devices: true } });
    if (!monitor) return;
    const power = monitor.devices.find((d) => d.role === 'POWER');
    const internet = monitor.devices.find((d) => d.role === 'INTERNET');
    const prev = {
      power: monitor.power as HomePowerState,
      internet: monitor.internet as HomeInternetState,
      powerSince: monitor.powerSince,
      internetSince: monitor.internetSince,
    };
    const next = nextHomeState(
      prev,
      {
        powerSeenAt: power?.lastSeenAt ?? null,
        internetSeenAt: internet?.lastSeenAt ?? null,
        internetAliveSince: internet?.aliveSince ?? null,
      },
      monitor.offlineAfterMinutes,
      new Date(),
      this.bootedAt
    );
    if (next.power === prev.power && next.internet === prev.internet) return;

    await prisma.$transaction(async (tx) => {
      // A ping and the timer can get here together: only the one that still finds
      // the state it started from goes on
      const claimed = await tx.homeMonitor.updateMany({
        where: { id: monitorId, power: prev.power, internet: prev.internet },
        data: next,
      });
      if (claimed.count === 0) return;

      const open = (kind: HomeOutageKind, startedAt: Date) =>
        tx.homeOutage.create({ data: { monitorId, kind, startedAt } });
      const close = (kind: HomeOutageKind, endedAt: Date) =>
        tx.homeOutage.updateMany({ where: { monitorId, kind, endedAt: null }, data: { endedAt } });

      if (next.power !== prev.power) {
        if (next.power === 'OFF') await open('POWER', next.powerSince!);
        if (next.power === 'ON') await close('POWER', next.powerSince!);
      }
      if (next.internet !== prev.internet) {
        if (next.internet === 'OFFLINE') await open('INTERNET', next.internetSince!);
        if (next.internet === 'ONLINE') await close('INTERNET', next.internetSince!);
      }
    });
  }

  private async sendPendingAlerts(monitorId: string): Promise<void> {
    const monitor = await prisma.homeMonitor.findUnique({ where: { id: monitorId }, include: monitorInclude });
    if (!monitor || monitor.alertsPaused || !isMailConfigured()) return;
    const pending = await prisma.homeOutage.findMany({
      where: {
        monitorId,
        OR: [
          { endedAt: null, alertSentAt: null },
          {
            endedAt: { gte: new Date(Date.now() - ALERT_MAX_AGE_MS) },
            alertSentAt: { not: null },
            recoverySentAt: null,
          },
        ],
      },
      orderBy: { startedAt: 'asc' },
    });
    for (const outage of pending) await this.sendAlert(monitor, outage);
  }

  private async sendAlert(monitor: MonitorRow, outage: OutageRow): Promise<void> {
    const kind = outage.kind as HomeOutageKind;
    const wants = (who: { notifyPower: boolean; notifyInternet: boolean }) =>
      kind === 'POWER' ? who.notifyPower : who.notifyInternet;
    const recipients = [
      ...(wants(monitor) ? [{ email: monitor.user.email, link: pageLink() as string | null }] : []),
      // Contacts have no account here: no link to a page they cannot open
      ...monitor.contacts.flatMap((c) => (c.email && wants(c) ? [{ email: c.email, link: null }] : [])),
    ];
    if (recipients.length === 0) return;

    // Claimed before sending, so two servers during a deploy do not both send it
    const field = outage.endedAt ? 'recoverySentAt' : 'alertSentAt';
    const claimed = await prisma.homeOutage.updateMany({
      where: { id: outage.id, [field]: null },
      data: { [field]: new Date() },
    });
    if (claimed.count === 0) return;

    const results = await Promise.all(
      recipients.map(async ({ email, link }) => {
        const message = {
          to: email,
          fromName: 'Tracking Me',
          ...buildHomeAlertEmail({
            homeName: monitor.name,
            kind,
            startedAt: outage.startedAt,
            endedAt: outage.endedAt,
            power: monitor.power as HomePowerState,
            link,
          }),
        };
        const first = await sendMail(message);
        return first.status === 'SENT' ? first : sendMail(message);
      })
    );
    // Nobody got it: give the claim back, the next check tries again
    if (results.every((r) => r.status !== 'SENT')) {
      await prisma.homeOutage.update({ where: { id: outage.id }, data: { [field]: null } });
    }
  }

  // --- The page ---------------------------------------------------------------

  /** Created on the first visit, with the two ping addresses ready to copy */
  private async getOrCreate(userId: string): Promise<MonitorRow> {
    const existing = await prisma.homeMonitor.findUnique({ where: { userId }, include: monitorInclude });
    if (existing) return existing;
    try {
      return await prisma.homeMonitor.create({
        data: {
          userId,
          devices: { create: HOME_DEVICE_ROLES.map((role) => ({ role, token: randomBytes(24).toString('base64url') })) },
        },
        include: monitorInclude,
      });
    } catch (error) {
      // Two tabs opened the page for the first time together
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
        return prisma.homeMonitor.findUniqueOrThrow({ where: { userId }, include: monitorInclude });
      }
      throw error;
    }
  }

  async get(userId: string, apiBase: string): Promise<HomeMonitorDTO> {
    const monitor = await this.getOrCreate(userId);
    const now = new Date();
    const openOutages = await prisma.homeOutage.findMany({
      where: { monitorId: monitor.id, endedAt: null },
      orderBy: { startedAt: 'desc' },
    });
    return {
      name: monitor.name,
      power: monitor.power as HomePowerState,
      internet: monitor.internet as HomeInternetState,
      powerSince: iso(monitor.powerSince),
      internetSince: iso(monitor.internetSince),
      offlineAfterMinutes: monitor.offlineAfterMinutes,
      alertsPaused: monitor.alertsPaused,
      notifyPower: monitor.notifyPower,
      notifyInternet: monitor.notifyInternet,
      ownerEmail: monitor.user.email,
      devices: HOME_DEVICE_ROLES.flatMap((role) => {
        const device = monitor.devices.find((d) => d.role === role);
        if (!device) return [];
        const pingUrl = `${apiBase}/casa/ping/${device.token}`;
        return {
          role,
          pingUrl,
          script: buildShellyScript(pingUrl),
          lastSeenAt: iso(device.lastSeenAt),
          online:
            device.lastSeenAt !== null &&
            now.getTime() - device.lastSeenAt.getTime() < monitor.offlineAfterMinutes * 60_000,
        };
      }),
      contacts: monitor.contacts.map(toContactDTO),
      openOutages: openOutages.map((o) => toOutageDTO(o, now)),
      monitoringSince: iso(
        monitor.devices.reduce<Date | null>(
          (first, { firstSeenAt: seen }) => (seen && (!first || seen < first) ? seen : first),
          null
        )
      ),
      isSetUp: monitor.devices.every((d) => d.lastSeenAt !== null),
      emailConfigured: isMailConfigured(),
    };
  }

  async update(userId: string, data: UpdateHomeMonitorDTO): Promise<void> {
    await this.getOrCreate(userId);
    await prisma.homeMonitor.update({ where: { userId }, data });
  }

  async history(userId: string, days: number): Promise<HomeOutageHistoryDTO> {
    const now = new Date();
    const from = new Date(now.getTime() - days * DAY_MS);
    const rows = await prisma.homeOutage.findMany({
      where: { monitor: { userId }, OR: [{ endedAt: null }, { endedAt: { gte: from } }] },
      orderBy: { startedAt: 'desc' },
    });
    const statsOf = (kind: HomeOutageKind) => outageStats(rows.filter((r) => r.kind === kind), from, now);
    return {
      outages: rows.map((r) => toOutageDTO(r, now)),
      power: statsOf('POWER'),
      internet: statsOf('INTERNET'),
      from: from.toISOString(),
    };
  }

  async setNote(userId: string, outageId: string, note: string | null): Promise<void> {
    const { count } = await prisma.homeOutage.updateMany({
      where: { id: outageId, monitor: { userId } },
      data: { note },
    });
    if (count === 0) throw new AppError('Interruzione non trovata', 404, 'NOT_FOUND');
  }

  /** For the ones made on purpose while testing. One still going on stays: it is the current state */
  async deleteOutage(userId: string, outageId: string): Promise<void> {
    const { count } = await prisma.homeOutage.deleteMany({
      where: { id: outageId, monitor: { userId }, endedAt: { not: null } },
    });
    if (count === 0) throw new AppError('Interruzione non trovata o ancora in corso', 404, 'NOT_FOUND');
  }

  async addContact(userId: string, data: ContactInput): Promise<HomeContactDTO> {
    const monitor = await this.getOrCreate(userId);
    if (monitor.contacts.length >= HOME_MAX_CONTACTS) {
      throw new AppError(`Puoi aggiungere al massimo ${HOME_MAX_CONTACTS} persone`, 400, 'TOO_MANY_CONTACTS');
    }
    if (data.email) this.assertNewEmail(monitor, data.email);
    return toContactDTO(await prisma.homeMonitorContact.create({ data: { ...data, monitorId: monitor.id } }));
  }

  async updateContact(userId: string, contactId: string, data: Partial<ContactInput>): Promise<void> {
    const monitor = await this.getOrCreate(userId);
    const contact = monitor.contacts.find((c) => c.id === contactId);
    if (!contact) throw new AppError('Persona non trovata', 404, 'NOT_FOUND');
    const { email, phone } = { ...contact, ...data };
    if (!email && !phone) throw new AppError('Serve almeno un’email o un telefono', 400, 'CONTACT_UNREACHABLE');
    if (data.email) this.assertNewEmail(monitor, data.email, contactId);
    await prisma.homeMonitorContact.update({ where: { id: contactId }, data });
  }

  async removeContact(userId: string, contactId: string): Promise<void> {
    const { count } = await prisma.homeMonitorContact.deleteMany({ where: { id: contactId, monitor: { userId } } });
    if (count === 0) throw new AppError('Persona non trovata', 404, 'NOT_FOUND');
  }

  async sendTestEmail(userId: string, contactId?: string): Promise<HomeTestEmailResultDTO> {
    const monitor = await this.getOrCreate(userId);
    const contact = contactId ? monitor.contacts.find((c) => c.id === contactId) : undefined;
    if (contactId && !contact) throw new AppError('Persona non trovata', 404, 'NOT_FOUND');
    if (contact && !contact.email) throw new AppError('Questa persona non ha un’email', 400, 'NO_EMAIL');
    const to = contact?.email ?? monitor.user.email;
    const result = await sendMail({
      to,
      fromName: 'Tracking Me',
      ...buildHomeTestEmail(monitor.name, contact ? null : pageLink()),
    });
    return { ...result, to };
  }

  private assertNewEmail(monitor: MonitorRow, email: string, exceptId?: string): void {
    const taken =
      monitor.user.email.toLowerCase() === email ||
      monitor.contacts.some((c) => c.email === email && c.id !== exceptId);
    if (taken) throw new AppError('Questa email riceve già gli avvisi', 409, 'DUPLICATE_CONTACT');
  }
}

export const homeMonitorService = new HomeMonitorService();
