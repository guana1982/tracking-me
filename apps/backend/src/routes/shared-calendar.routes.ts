import type { FastifyPluginAsync } from 'fastify';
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
const calendarIdOf = (params: { calendarId: string }) => sharedCalendarIdSchema.parse(params.calendarId);

export const sharedCalendarRoutes: FastifyPluginAsync = async (fastify) => {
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
