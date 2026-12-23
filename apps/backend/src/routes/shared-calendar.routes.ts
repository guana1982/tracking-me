import type { FastifyPluginAsync, FastifyRequest } from 'fastify';
import {
  createSharedCalendarMemberSchema,
  createSharedCalendarSchema,
  markSharedCalendarNotificationsSeenSchema,
  renameSharedCalendarSchema,
  sharedCalendarEventInputSchema,
  sharedCalendarIdSchema,
  sharedCalendarRangeSchema,
  updateSharedCalendarMemberSchema,
} from '@budget/shared';
import { sharedCalendarService } from '../services/shared-calendar.service.js';

type CalendarParams = { Params: { calendarId: string } };
type MemberParams = { Params: { calendarId: string; memberId: string } };
type EventParams = { Params: { calendarId: string; eventId: string } };

const tags = ['Shared calendars'];

/** Public origin of this API as the browser reached it (Railway terminates TLS in front of us) */
export function apiBaseUrl(request: FastifyRequest): string {
  const first = (value: string | string[] | undefined) => (Array.isArray(value) ? value[0] : value)?.split(',')[0]?.trim();
  const configured = process.env.PUBLIC_API_URL;
  if (configured) return configured.replace(/\/+$/, '');
  const proto = first(request.headers['x-forwarded-proto']) || request.protocol;
  const host = first(request.headers['x-forwarded-host']) || request.headers.host;
  return `${proto}://${host}`;
}
const calendarIdOf = (params: { calendarId: string }) => sharedCalendarIdSchema.parse(params.calendarId);

export const sharedCalendarRoutes: FastifyPluginAsync = async (fastify) => {
  fastify.get<CalendarParams>('/:calendarId/feed', {
    schema: { tags, summary: 'My iCal subscription link for this calendar (created on first ask)' },
    handler: async (request) => ({
      success: true,
      data: await sharedCalendarService.getFeed(calendarIdOf(request.params), request.authUser!, apiBaseUrl(request)),
    }),
  });

  fastify.post<CalendarParams>('/:calendarId/feed/reset', {
    schema: { tags, summary: 'Replace my iCal link: the old one stops working' },
    handler: async (request) => ({
      success: true,
      data: await sharedCalendarService.resetFeed(calendarIdOf(request.params), request.authUser!, apiBaseUrl(request)),
    }),
  });

  fastify.get('/notifications', {
    schema: { tags, summary: 'Invitations and events others added, for the in-app bell' },
    handler: async (request) => ({
      success: true,
      data: await sharedCalendarService.listNotifications(request.authUser!),
    }),
  });

  fastify.post('/notifications/seen', {
    schema: { tags, summary: 'Mark the bell as read, for one calendar or all of them' },
    handler: async (request) => {
      const { calendarId } = markSharedCalendarNotificationsSeenSchema.parse(request.body ?? {});
      await sharedCalendarService.markNotificationsSeen(request.authUser!, calendarId);
      return { success: true };
    },
  });

  fastify.get('/', {
    schema: { tags, summary: 'Calendars the current account belongs to (claims pending invitations)' },
    handler: async (request) => ({ success: true, data: await sharedCalendarService.listCalendars(request.authUser!) }),
  });

  fastify.post('/', {
    schema: { tags, summary: 'Create a calendar and invite people by Google email' },
    handler: async (request, reply) => {
      const data = createSharedCalendarSchema.parse(request.body);
      reply.status(201);
      return { success: true, data: await sharedCalendarService.createCalendar(request.authUser!, data) };
    },
  });

  fastify.get<CalendarParams>('/:calendarId', {
    schema: { tags, summary: 'Calendar name and members; marks it as read' },
    handler: async (request) => ({
      success: true,
      data: await sharedCalendarService.getCalendar(calendarIdOf(request.params), request.authUser!),
    }),
  });

  fastify.put<CalendarParams>('/:calendarId', {
    schema: { tags, summary: 'Rename a calendar' },
    handler: async (request) => {
      const { name } = renameSharedCalendarSchema.parse(request.body);
      await sharedCalendarService.renameCalendar(calendarIdOf(request.params), request.authUser!, name);
      return { success: true };
    },
  });

  fastify.delete<CalendarParams>('/:calendarId', {
    schema: { tags, summary: 'Delete a calendar (owner only)' },
    handler: async (request) => {
      await sharedCalendarService.deleteCalendar(calendarIdOf(request.params), request.authUser!);
      return { success: true };
    },
  });

  fastify.post<CalendarParams>('/:calendarId/members', {
    schema: { tags, summary: 'Invite a Google account by email' },
    handler: async (request, reply) => {
      const data = createSharedCalendarMemberSchema.parse(request.body);
      reply.status(201);
      return {
        success: true,
        data: await sharedCalendarService.addMember(calendarIdOf(request.params), request.authUser!, data),
      };
    },
  });

  fastify.put<MemberParams>('/:calendarId/members/:memberId', {
    schema: { tags, summary: 'Rename a member or toggle your own email notifications' },
    handler: async (request) => {
      const memberId = sharedCalendarIdSchema.parse(request.params.memberId);
      const data = updateSharedCalendarMemberSchema.parse(request.body);
      await sharedCalendarService.updateMember(calendarIdOf(request.params), memberId, request.authUser!, data);
      return { success: true };
    },
  });

  fastify.post<MemberParams>('/:calendarId/members/:memberId/invite', {
    schema: { tags, summary: 'Send the invitation email again' },
    handler: async (request) => {
      const memberId = sharedCalendarIdSchema.parse(request.params.memberId);
      return {
        success: true,
        data: await sharedCalendarService.inviteMember(calendarIdOf(request.params), memberId, request.authUser!),
      };
    },
  });

  fastify.delete<MemberParams>('/:calendarId/members/:memberId', {
    schema: { tags, summary: 'Remove a member (owner) or leave the calendar' },
    handler: async (request) => {
      const memberId = sharedCalendarIdSchema.parse(request.params.memberId);
      await sharedCalendarService.removeMember(calendarIdOf(request.params), memberId, request.authUser!);
      return { success: true };
    },
  });

  fastify.get<CalendarParams & { Querystring: { from?: string; to?: string } }>('/:calendarId/events', {
    schema: { tags, summary: 'Events that touch a date range (from, to: yyyy-MM-dd)' },
    handler: async (request) => {
      const { from, to } = sharedCalendarRangeSchema.parse(request.query);
      return {
        success: true,
        data: await sharedCalendarService.listEvents(calendarIdOf(request.params), request.authUser!, from, to),
      };
    },
  });

  fastify.post<CalendarParams>('/:calendarId/events', {
    schema: { tags, summary: 'Add an event, visible to every member' },
    handler: async (request, reply) => {
      const data = sharedCalendarEventInputSchema.parse(request.body);
      reply.status(201);
      return {
        success: true,
        data: await sharedCalendarService.createEvent(calendarIdOf(request.params), request.authUser!, data),
      };
    },
  });

  fastify.put<EventParams>('/:calendarId/events/:eventId', {
    schema: { tags, summary: 'Edit an event' },
    handler: async (request) => {
      const eventId = sharedCalendarIdSchema.parse(request.params.eventId);
      const data = sharedCalendarEventInputSchema.parse(request.body);
      await sharedCalendarService.updateEvent(calendarIdOf(request.params), eventId, request.authUser!, data);
      return { success: true };
    },
  });

  fastify.delete<EventParams>('/:calendarId/events/:eventId', {
    schema: { tags, summary: 'Delete an event' },
    handler: async (request) => {
      const eventId = sharedCalendarIdSchema.parse(request.params.eventId);
      await sharedCalendarService.deleteEvent(calendarIdOf(request.params), eventId, request.authUser!);
      return { success: true };
    },
  });
};

const FEED_FILE = /^([A-Za-z0-9_-]{20,64})\.ics$/;

/**
 * Public, no login: phone calendars fetch the feed on their own. The secret token
 * in the path is the only key, so unknown tokens get a plain 404.
 */
export const sharedCalendarFeedRoutes: FastifyPluginAsync = async (fastify) => {
  fastify.get<{ Params: { file: string } }>('/calendario/:file', {
    schema: { tags, summary: 'iCal feed of a shared calendar, by secret token' },
    handler: async (request, reply) => {
      const token = FEED_FILE.exec(request.params.file)?.[1];
      const body = token ? await sharedCalendarService.renderFeed(token) : null;
      if (!body) return reply.status(404).type('text/plain; charset=utf-8').send('Calendario non trovato');
      return reply
        .header('cache-control', 'private, max-age=300')
        .header('content-disposition', 'inline; filename="calendario.ics"')
        .type('text/calendar; charset=utf-8')
        .send(body);
    },
  });
};
