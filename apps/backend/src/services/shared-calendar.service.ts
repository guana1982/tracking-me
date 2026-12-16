import type {
  CreateSharedCalendarDTO,
  CreateSharedCalendarMemberDTO,
  SharedCalendarColor,
  SharedCalendarCreatedDTO,
  SharedCalendarDTO,
  SharedCalendarEventDTO,
  SharedCalendarEventInputDTO,
  SharedCalendarFeedDTO,
  SharedCalendarInviteResultDTO,
  SharedCalendarMemberCreatedDTO,
  SharedCalendarMemberDTO,
  SharedCalendarNotificationDTO,
  SharedCalendarNotificationsDTO,
  SharedCalendarSummaryDTO,
  UpdateSharedCalendarMemberDTO,
} from '@budget/shared';
import { SHARED_CALENDAR_COLORS } from '@budget/shared';
import type { Prisma } from '@prisma/client';
import { prisma } from '../lib/prisma.js';
import { AppError } from '../lib/error-handler.js';
import type { AuthUser } from '../auth/auth.middleware.js';
import { sendMail } from '../lib/mailer.js';
import { randomBytes } from 'node:crypto';
import { buildEventIcs, buildFeedIcs, googleCalendarLink, type IcsMethod } from './shared-calendar-ics.js';
import {
  buildCalendarEventEmail,
  buildCalendarInviteEmail,
  eventEmailRecipients,
  type CalendarEventAction,
  sharedCalendarLink,
} from './shared-calendar-mail.js';

type MemberRow = Prisma.SharedCalendarMemberGetPayload<object>;
type EventRow = Prisma.SharedCalendarEventGetPayload<object>;
type EventWithCalendar = Prisma.SharedCalendarEventGetPayload<{ include: { calendar: { include: { members: true } } } }>;

export function feedLinks(apiBaseUrl: string, token: string): SharedCalendarFeedDTO {
  const url = `${apiBaseUrl.replace(/\/+$/, '')}/ical/calendario/${token}.ics`;
  const webcalUrl = url.replace(/^https?:/, 'webcal:');
  return { url, webcalUrl, googleUrl: `https://calendar.google.com/calendar/render?cid=${encodeURIComponent(webcalUrl)}` };
}

const logNoticeError = (error: unknown) =>
  console.error(`Calendar notification failed: ${error instanceof Error ? error.message : String(error)}`);

const NOTIFICATION_WINDOW_DAYS = 30;
const NOTIFICATION_LIMIT = 30;

const normalizeEmail = (email: string | null | undefined) => (email ? email.trim().toLowerCase() : null);
/** Events from this many days ago on go into the subscription feed */
const FEED_PAST_DAYS = 90;
const FEED_MAX_EVENTS = 2000;
const newFeedToken = () => randomBytes(24).toString('base64url');

const dateKey = (date: Date) => date.toISOString().slice(0, 10);
const toDate = (value: string) => new Date(`${value}T00:00:00.000Z`);
const frontendUrl = () => process.env.FRONTEND_URL || 'http://localhost:5173';
const asColor = (value: string): SharedCalendarColor =>
  (SHARED_CALENDAR_COLORS as readonly string[]).includes(value) ? (value as SharedCalendarColor) : 'blue';

/**
 * Month calendars shared across Google accounts, the same way as Tricount groups:
 * a member row carries the invited email and is linked to the account on its first visit.
 * Every member sees and edits every event.
 */
export class SharedCalendarService {
  // ---------------------------------------------------------------------------
  // Access
  // ---------------------------------------------------------------------------

  private async claimInvitations(user: AuthUser): Promise<void> {
    const email = normalizeEmail(user.email);
    if (!email) return;
    const pending = await prisma.sharedCalendarMember.findMany({ where: { email, userId: null } });
    for (const member of pending) {
      const alreadyIn = await prisma.sharedCalendarMember.findFirst({
        where: { calendarId: member.calendarId, userId: user.id },
      });
      if (alreadyIn) continue;
      await prisma.sharedCalendarMember.update({ where: { id: member.id }, data: { userId: user.id } });
    }
  }

  /** The viewer's member row, or 404 so other calendars stay invisible */
  private async requireMembership(calendarId: string, user: AuthUser): Promise<MemberRow> {
    await this.claimInvitations(user);
    const member = await prisma.sharedCalendarMember.findFirst({ where: { calendarId, userId: user.id } });
    if (!member) throw new AppError('Calendario non trovato', 404, 'NOT_FOUND');
    return member;
  }

  private async requireMember(calendarId: string, memberId: string): Promise<MemberRow> {
    const member = await prisma.sharedCalendarMember.findFirst({ where: { id: memberId, calendarId } });
    if (!member) throw new AppError('Persona non trovata', 404, 'NOT_FOUND');
    return member;
  }

  private async assertEmailFree(calendarId: string, email: string): Promise<void> {
    const taken = await prisma.sharedCalendarMember.findFirst({ where: { calendarId, email } });
    if (taken) throw new AppError(`${email} è già nel calendario`, 409, 'EMAIL_TAKEN');
  }

  // ---------------------------------------------------------------------------
  // Calendars
  // ---------------------------------------------------------------------------

  async listCalendars(user: AuthUser): Promise<SharedCalendarSummaryDTO[]> {
    await this.claimInvitations(user);
    const today = toDate(dateKey(new Date()));
    const calendars = await prisma.sharedCalendar.findMany({
      where: { members: { some: { userId: user.id } } },
      include: {
        _count: {
          select: {
            members: true,
            events: { where: { OR: [{ date: { gte: today } }, { endDate: { gte: today } }] } },
          },
        },
      },
      orderBy: { createdAt: 'asc' },
    });
    return calendars.map((c) => ({
      id: c.id,
      name: c.name,
      memberCount: c._count.members,
      isOwner: c.ownerUserId === user.id,
      upcomingCount: c._count.events,
    }));
  }

  async getCalendar(calendarId: string, user: AuthUser): Promise<SharedCalendarDTO> {
    const me = await this.requireMembership(calendarId, user);
    // Opening the calendar (and the page's polling while it stays open) clears its news on the bell
    await prisma.sharedCalendarMember.update({ where: { id: me.id }, data: { lastSeenAt: new Date() } });
    const calendar = await prisma.sharedCalendar.findUniqueOrThrow({
      where: { id: calendarId },
      include: { members: { orderBy: { createdAt: 'asc' } } },
    });
    return {
      id: calendar.id,
      name: calendar.name,
      members: calendar.members.map((m) => this.toMemberDTO(m, calendar.ownerUserId, user.id)),
      myMemberId: me.id,
      isOwner: calendar.ownerUserId === user.id,
    };
  }

  async createCalendar(user: AuthUser, data: CreateSharedCalendarDTO): Promise<SharedCalendarCreatedDTO> {
    const myEmail = normalizeEmail(user.email);
    const seen = new Set<string>(myEmail ? [myEmail] : []);
    const others = (data.members ?? []).filter((m) => {
      const email = normalizeEmail(m.email)!;
      if (seen.has(email)) return false;
      seen.add(email);
      return true;
    });
    const calendar = await prisma.sharedCalendar.create({
      data: {
        name: data.name,
        ownerUserId: user.id,
        members: {
          create: [
            { displayName: data.myName, email: myEmail, userId: user.id, lastSeenAt: new Date() },
            ...others.map((m) => ({
              displayName: m.displayName,
              email: normalizeEmail(m.email),
              invitedByUserId: user.id,
            })),
          ],
        },
      },
      include: { members: true },
    });
    const invites: SharedCalendarInviteResultDTO[] = [];
    for (const member of calendar.members) {
      if (member.email && member.userId !== user.id) invites.push(await this.sendInvite(calendar.id, member.id, user));
    }
    return { id: calendar.id, invites };
  }

  async renameCalendar(calendarId: string, user: AuthUser, name: string): Promise<void> {
    await this.requireMembership(calendarId, user);
    await prisma.sharedCalendar.update({ where: { id: calendarId }, data: { name } });
  }

  /** Owner only: members and events go with it (FK cascade) */
  async deleteCalendar(calendarId: string, user: AuthUser): Promise<void> {
    await this.requireMembership(calendarId, user);
    const calendar = await prisma.sharedCalendar.findUniqueOrThrow({ where: { id: calendarId } });
    if (calendar.ownerUserId !== user.id) {
      throw new AppError('Solo chi ha creato il calendario può eliminarlo', 403, 'FORBIDDEN');
    }
    await prisma.sharedCalendar.delete({ where: { id: calendarId } });
  }

  // ---------------------------------------------------------------------------
  // Members
  // ---------------------------------------------------------------------------

  async addMember(
    calendarId: string,
    user: AuthUser,
    data: CreateSharedCalendarMemberDTO
  ): Promise<SharedCalendarMemberCreatedDTO> {
    await this.requireMembership(calendarId, user);
    const email = normalizeEmail(data.email)!;
    await this.assertEmailFree(calendarId, email);
    const member = await prisma.sharedCalendarMember.create({
      data: { calendarId, displayName: data.displayName, email, invitedByUserId: user.id },
    });
    return { id: member.id, invite: await this.sendInvite(calendarId, member.id, user) };
  }

  async inviteMember(calendarId: string, memberId: string, user: AuthUser): Promise<SharedCalendarInviteResultDTO> {
    await this.requireMembership(calendarId, user);
    const member = await this.requireMember(calendarId, memberId);
    if (!member.email) throw new AppError('Questa persona non ha una email', 400, 'NO_EMAIL');
    return this.sendInvite(calendarId, memberId, user);
  }

  private async sendInvite(
    calendarId: string,
    memberId: string,
    user: AuthUser
  ): Promise<SharedCalendarInviteResultDTO> {
    const calendar = await prisma.sharedCalendar.findUniqueOrThrow({
      where: { id: calendarId },
      include: { members: true },
    });
    const member = calendar.members.find((m) => m.id === memberId)!;
    const inviterName =
      calendar.members.find((m) => m.userId === user.id)?.displayName || user.name || user.email;
    const link = sharedCalendarLink(frontendUrl(), calendarId);
    const mail = buildCalendarInviteEmail({
      inviterName,
      inviteeName: member.displayName,
      inviteeEmail: member.email!,
      calendarName: calendar.name,
      link,
    });
    const result = await sendMail({ to: member.email!, replyTo: user.email, fromName: inviterName, ...mail });
    return { status: result.status, email: member.email!, link, ...(result.error ? { error: result.error } : {}) };
  }

  async updateMember(
    calendarId: string,
    memberId: string,
    user: AuthUser,
    data: UpdateSharedCalendarMemberDTO
  ): Promise<void> {
    await this.requireMembership(calendarId, user);
    const member = await this.requireMember(calendarId, memberId);
    if (data.emailNotifications !== undefined && member.userId !== user.id) {
      throw new AppError('Puoi cambiare solo le tue notifiche email', 403, 'FORBIDDEN');
    }
    await prisma.sharedCalendarMember.update({
      where: { id: memberId },
      data: {
        ...(data.displayName !== undefined ? { displayName: data.displayName } : {}),
        ...(data.emailNotifications !== undefined ? { emailNotifications: data.emailNotifications } : {}),
      },
    });
  }

  /** The owner removes anyone else; everyone else can only leave */
  async removeMember(calendarId: string, memberId: string, user: AuthUser): Promise<void> {
    const me = await this.requireMembership(calendarId, user);
    const member = await this.requireMember(calendarId, memberId);
    const calendar = await prisma.sharedCalendar.findUniqueOrThrow({ where: { id: calendarId } });
    if (member.userId === calendar.ownerUserId) {
      throw new AppError('Chi ha creato il calendario non può essere rimosso', 400, 'OWNER_MEMBER');
    }
    if (calendar.ownerUserId !== user.id && member.id !== me.id) {
      throw new AppError('Solo chi ha creato il calendario può rimuovere altre persone', 403, 'FORBIDDEN');
    }
    await prisma.sharedCalendarMember.delete({ where: { id: memberId } });
  }

  // ---------------------------------------------------------------------------
  // Events
  // ---------------------------------------------------------------------------

  /** Events that touch [from, to], multi-day ones included */
  async listEvents(calendarId: string, user: AuthUser, from: string, to: string): Promise<SharedCalendarEventDTO[]> {
    await this.requireMembership(calendarId, user);
    const [events, members] = await Promise.all([
      prisma.sharedCalendarEvent.findMany({
        where: {
          calendarId,
          date: { lte: toDate(to) },
          OR: [{ date: { gte: toDate(from) } }, { endDate: { gte: toDate(from) } }],
        },
        orderBy: [{ date: 'asc' }, { startTime: { sort: 'asc', nulls: 'first' } }, { createdAt: 'asc' }],
      }),
      prisma.sharedCalendarMember.findMany({ where: { calendarId, userId: { not: null } } }),
    ]);
    const nameByUser = new Map(members.map((m) => [m.userId!, m.displayName]));
    return events.map((e) => this.toEventDTO(e, nameByUser));
  }

  async createEvent(calendarId: string, user: AuthUser, data: SharedCalendarEventInputDTO): Promise<{ id: string }> {
    await this.requireMembership(calendarId, user);
    const event = await prisma.sharedCalendarEvent.create({
      data: { calendarId, ...this.eventData(data), createdByUserId: user.id },
    });
    await prisma.sharedCalendar.update({ where: { id: calendarId }, data: { updatedAt: new Date() } });
    this.notifyInBackground(event.id, 'created', user);
    return { id: event.id };
  }

  async updateEvent(
    calendarId: string,
    eventId: string,
    user: AuthUser,
    data: SharedCalendarEventInputDTO
  ): Promise<void> {
    await this.requireMembership(calendarId, user);
    await this.requireEvent(calendarId, eventId);
    await prisma.sharedCalendarEvent.update({ where: { id: eventId }, data: this.eventData(data) });
    this.notifyInBackground(eventId, 'updated', user);
  }

  async deleteEvent(calendarId: string, eventId: string, user: AuthUser): Promise<void> {
    await this.requireMembership(calendarId, user);
    await this.requireEvent(calendarId, eventId);
    // Read it before it goes, the cancellation needs its dates and UID
    const snapshot = await this.loadEventForNotice(eventId);
    await prisma.sharedCalendarEvent.delete({ where: { id: eventId } });
    if (snapshot) {
      void this.notifyEvent(snapshot, 'deleted', user).catch(logNoticeError);
    }
  }

  private async requireEvent(calendarId: string, eventId: string): Promise<EventRow> {
    const event = await prisma.sharedCalendarEvent.findFirst({ where: { id: eventId, calendarId } });
    if (!event) throw new AppError('Evento non trovato', 404, 'NOT_FOUND');
    return event;
  }

  private eventData(data: SharedCalendarEventInputDTO) {
    return {
      title: data.title,
      date: toDate(data.date),
      endDate: data.endDate ? toDate(data.endDate) : null,
      startTime: data.startTime || null,
      endTime: data.startTime ? data.endTime || null : null,
      color: data.color ?? 'blue',
      notes: data.notes || null,
    };
  }

  private loadEventForNotice(eventId: string) {
    return prisma.sharedCalendarEvent.findUnique({
      where: { id: eventId },
      include: { calendar: { include: { members: true } } },
    });
  }

  /** Emails go out in the background: a slow or failing provider never blocks saving */
  private notifyInBackground(eventId: string, action: CalendarEventAction, user: AuthUser): void {
    void this.loadEventForNotice(eventId)
      .then((event) => (event ? this.notifyEvent(event, action, user) : undefined))
      .catch(logNoticeError);
  }

  /**
   * Email the other members with a calendar invitation (or its cancellation), so
   * the event lands in their phone calendar and alerts before it starts.
   * The creator is the invitation's organizer and gets none; everyone else gets
   * every version, the person editing included, so their calendar copy stays current.
   */
  private async notifyEvent(event: EventWithCalendar, action: CalendarEventAction, user: AuthUser): Promise<void> {
    const members = event.calendar.members;
    const organizerUserId = event.createdByUserId ?? user.id;
    const recipients = eventEmailRecipients(members, organizerUserId);
    if (recipients.length === 0) return;

    const authorName = members.find((m) => m.userId === user.id)?.displayName || user.name || user.email;
    const organizerMember = members.find((m) => m.userId === organizerUserId);
    const organizer = {
      name: organizerMember?.displayName || authorName,
      email: organizerMember?.email || process.env.MAIL_FROM || user.email,
    };
    const link = sharedCalendarLink(frontendUrl(), event.calendarId);
    const when = {
      date: dateKey(event.date),
      endDate: event.endDate ? dateKey(event.endDate) : null,
      startTime: event.startTime,
      endTime: event.endTime,
    };
    const method: IcsMethod = action === 'deleted' ? 'CANCEL' : 'REQUEST';
    const stamp = action === 'deleted' ? new Date() : event.updatedAt;
    // Seconds since creation: grows with every edit, and the cancellation comes after them all
    const sequence = Math.max(0, Math.floor((stamp.getTime() - event.createdAt.getTime()) / 1000)) + (action === 'deleted' ? 1 : 0);
    const googleLink = googleCalendarLink({ title: event.title, notes: event.notes, link, ...when });

    for (const recipient of recipients) {
      const mail = buildCalendarEventEmail({
        action,
        authorName,
        recipientName: recipient.displayName,
        calendarName: event.calendar.name,
        title: event.title,
        notes: event.notes,
        link,
        googleCalendarLink: googleLink,
        ...when,
      });
      const ics = buildEventIcs(method, {
        id: event.id,
        title: event.title,
        notes: event.notes,
        ...when,
        sequence,
        stamp,
        organizer,
        attendee: { name: recipient.displayName, email: recipient.email! },
        calendarName: event.calendar.name,
        link,
      });
      await sendMail({
        to: recipient.email!,
        replyTo: user.email,
        fromName: authorName,
        ...mail,
        calendar: { method, content: ics, filename: action === 'deleted' ? 'annullato.ics' : 'invito.ics' },
      });
    }
  }

  // ---------------------------------------------------------------------------
  // iCal subscription feed
  // ---------------------------------------------------------------------------

  /** The member's personal subscription link, created on first ask */
  async getFeed(calendarId: string, user: AuthUser, apiBaseUrl: string): Promise<SharedCalendarFeedDTO> {
    const member = await this.requireMembership(calendarId, user);
    const token =
      member.feedToken ??
      (await prisma.sharedCalendarMember.update({ where: { id: member.id }, data: { feedToken: newFeedToken() } }))
        .feedToken!;
    return feedLinks(apiBaseUrl, token);
  }

  /** A new secret: phones subscribed with the old link stop receiving events */
  async resetFeed(calendarId: string, user: AuthUser, apiBaseUrl: string): Promise<SharedCalendarFeedDTO> {
    const member = await this.requireMembership(calendarId, user);
    const { feedToken } = await prisma.sharedCalendarMember.update({
      where: { id: member.id },
      data: { feedToken: newFeedToken() },
    });
    return feedLinks(apiBaseUrl, feedToken!);
  }

  /** The .ics body for a secret token, or null when the token is unknown (or the member was removed) */
  async renderFeed(token: string): Promise<string | null> {
    const member = await prisma.sharedCalendarMember.findUnique({
      where: { feedToken: token },
      include: { calendar: true },
    });
    if (!member) return null;
    const since = toDate(dateKey(new Date(Date.now() - FEED_PAST_DAYS * 24 * 60 * 60 * 1000)));
    const events = await prisma.sharedCalendarEvent.findMany({
      where: { calendarId: member.calendarId, OR: [{ date: { gte: since } }, { endDate: { gte: since } }] },
      orderBy: { date: 'asc' },
      take: FEED_MAX_EVENTS,
    });
    const link = sharedCalendarLink(frontendUrl(), member.calendarId);
    return buildFeedIcs(
      member.calendar.name,
      events.map((e) => ({
        id: e.id,
        title: e.title,
        notes: e.notes,
        date: dateKey(e.date),
        endDate: e.endDate ? dateKey(e.endDate) : null,
        startTime: e.startTime,
        endTime: e.endTime,
        sequence: Math.max(0, Math.floor((e.updatedAt.getTime() - e.createdAt.getTime()) / 1000)),
        stamp: e.updatedAt,
        calendarName: member.calendar.name,
        link,
      }))
    );
  }

  // ---------------------------------------------------------------------------
  // In-app bell
  // ---------------------------------------------------------------------------

  /** Invitations and events others added in the viewer's calendars over the last month */
  async listNotifications(user: AuthUser): Promise<SharedCalendarNotificationsDTO> {
    await this.claimInvitations(user);
    const memberships = await prisma.sharedCalendarMember.findMany({
      where: { userId: user.id },
      include: { calendar: { include: { members: true } } },
    });
    if (memberships.length === 0) return { unreadCount: 0, items: [] };

    const since = new Date(Date.now() - NOTIFICATION_WINDOW_DAYS * 24 * 60 * 60 * 1000);
    // Before the first visit the baseline is the invitation itself
    const seenAt = (m: MemberRow) => m.lastSeenAt ?? m.createdAt;
    const byOthers = { createdByUserId: { not: user.id } };
    const [events, unreadEvents] = await Promise.all([
      prisma.sharedCalendarEvent.findMany({
        where: { calendarId: { in: memberships.map((m) => m.calendarId) }, createdAt: { gte: since }, ...byOthers },
        orderBy: { createdAt: 'desc' },
        take: NOTIFICATION_LIMIT,
      }),
      prisma.sharedCalendarEvent.count({
        where: {
          ...byOthers,
          OR: memberships.map((m) => ({ calendarId: m.calendarId, createdAt: { gt: seenAt(m) } })),
        },
      }),
    ]);

    const nameIn = (members: MemberRow[], userId: string | null) =>
      members.find((m) => m.userId && m.userId === userId)?.displayName ?? 'Qualcuno';
    const membershipByCalendar = new Map(memberships.map((m) => [m.calendarId, m]));

    const invites: SharedCalendarNotificationDTO[] = memberships
      .filter((m) => m.invitedByUserId && m.invitedByUserId !== user.id && m.createdAt >= since)
      .map((m) => ({
        id: m.id,
        kind: 'INVITE',
        calendarId: m.calendarId,
        calendarName: m.calendar.name,
        authorName: nameIn(m.calendar.members, m.invitedByUserId),
        title: null,
        date: null,
        startTime: null,
        createdAt: m.createdAt.toISOString(),
        unread: m.lastSeenAt === null,
      }));

    const eventItems: SharedCalendarNotificationDTO[] = events.map((e) => {
      const membership = membershipByCalendar.get(e.calendarId)!;
      return {
        id: e.id,
        kind: 'EVENT',
        calendarId: e.calendarId,
        calendarName: membership.calendar.name,
        authorName: nameIn(membership.calendar.members, e.createdByUserId),
        title: e.title,
        date: dateKey(e.date),
        startTime: e.startTime,
        createdAt: e.createdAt.toISOString(),
        unread: e.createdAt > seenAt(membership),
      };
    });

    const items = [...invites, ...eventItems]
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
      .slice(0, NOTIFICATION_LIMIT);
    return { unreadCount: unreadEvents + invites.filter((i) => i.unread).length, items };
  }

  async markNotificationsSeen(user: AuthUser, calendarId?: string): Promise<void> {
    await prisma.sharedCalendarMember.updateMany({
      where: { userId: user.id, ...(calendarId ? { calendarId } : {}) },
      data: { lastSeenAt: new Date() },
    });
  }

  // ---------------------------------------------------------------------------
  // Mapping
  // ---------------------------------------------------------------------------

  private toMemberDTO(m: MemberRow, ownerUserId: string, viewerId: string): SharedCalendarMemberDTO {
    return {
      id: m.id,
      displayName: m.displayName,
      email: m.email,
      isOwner: m.userId === ownerUserId,
      hasJoined: m.userId !== null,
      isMe: m.userId === viewerId,
      emailNotifications: m.emailNotifications,
    };
  }

  private toEventDTO(e: EventRow, nameByUser: Map<string, string>): SharedCalendarEventDTO {
    return {
      id: e.id,
      calendarId: e.calendarId,
      title: e.title,
      date: dateKey(e.date),
      endDate: e.endDate ? dateKey(e.endDate) : null,
      startTime: e.startTime,
      endTime: e.endTime,
      color: asColor(e.color),
      notes: e.notes,
      createdByName: e.createdByUserId ? nameByUser.get(e.createdByUserId) ?? null : null,
      createdAt: e.createdAt.toISOString(),
      updatedAt: e.updatedAt.toISOString(),
    };
  }
}

export const sharedCalendarService = new SharedCalendarService();
