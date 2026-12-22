import type { FastifyPluginAsync } from 'fastify';
import {
  homeContactInputSchema,
  homeOutageHistoryQuerySchema,
  homeTestEmailSchema,
  homeViewQuerySchema,
  updateHomeContactSchema,
  updateHomeMonitorSchema,
  updateHomeOutageSchema,
} from '@budget/shared';
import { homeMonitorService } from '../services/home-monitor.service.js';
import { apiBaseUrl } from './shared-calendar.routes.js';

const tags = ['Home monitor'];
type OutageParams = { Params: { outageId: string } };
type ContactParams = { Params: { contactId: string } };

export const homeMonitorRoutes: FastifyPluginAsync = async (fastify) => {
  fastify.get('/', {
    schema: { tags, summary: 'Power and internet state, plugs, contacts and settings (?home= for a shared house)' },
    handler: async (request) => {
      const { home } = homeViewQuerySchema.parse(request.query);
      return { success: true, data: await homeMonitorService.get(request.authUser!, apiBaseUrl(request), home) };
    },
  });

  fastify.get('/homes', {
    schema: { tags, summary: 'The viewer’s own house and the ones shared with them' },
    handler: async (request) => ({ success: true, data: await homeMonitorService.listHomes(request.authUser!) }),
  });

  fastify.put('/', {
    schema: { tags, summary: 'Change name, silence window and alert settings' },
    handler: async (request) => {
      await homeMonitorService.update(request.authUser!.id, updateHomeMonitorSchema.parse(request.body));
      return { success: true };
    },
  });

  fastify.get('/outages', {
    schema: { tags, summary: 'Outages of the last N days with totals' },
    handler: async (request) => {
      const { days } = homeOutageHistoryQuerySchema.parse(request.query);
      const { home } = homeViewQuerySchema.parse(request.query);
      return { success: true, data: await homeMonitorService.history(request.authUser!, days, home) };
    },
  });

  fastify.put<OutageParams>('/outages/:outageId', {
    schema: { tags, summary: 'Write a note on an outage' },
    handler: async (request) => {
      const { note } = updateHomeOutageSchema.parse(request.body);
      await homeMonitorService.setNote(request.authUser!.id, request.params.outageId, note);
      return { success: true };
    },
  });

  fastify.delete<OutageParams>('/outages/:outageId', {
    schema: { tags, summary: 'Remove a finished outage from the history' },
    handler: async (request) => {
      await homeMonitorService.deleteOutage(request.authUser!.id, request.params.outageId);
      return { success: true };
    },
  });

  fastify.post('/contacts', {
    schema: { tags, summary: 'Add someone who gets the alerts' },
    handler: async (request) => ({
      success: true,
      data: await homeMonitorService.addContact(request.authUser!.id, homeContactInputSchema.parse(request.body)),
    }),
  });

  fastify.put<ContactParams>('/contacts/:contactId', {
    schema: { tags, summary: 'Change a contact' },
    handler: async (request) => {
      const data = updateHomeContactSchema.parse(request.body);
      return {
        success: true,
        data: await homeMonitorService.updateContact(request.authUser!.id, request.params.contactId, data),
      };
    },
  });

  fastify.post<ContactParams>('/contacts/:contactId/invite', {
    schema: { tags, summary: 'Send the page invitation again' },
    handler: async (request) => ({
      success: true,
      data: await homeMonitorService.resendInvite(request.authUser!.id, request.params.contactId),
    }),
  });

  fastify.delete<ContactParams>('/contacts/:contactId', {
    schema: { tags, summary: 'Remove a contact' },
    handler: async (request) => {
      await homeMonitorService.removeContact(request.authUser!.id, request.params.contactId);
      return { success: true };
    },
  });

  fastify.post('/test-email', {
    schema: { tags, summary: 'Send a test email to the owner or to one contact' },
    handler: async (request) => {
      const { contactId } = homeTestEmailSchema.parse(request.body ?? {});
      return { success: true, data: await homeMonitorService.sendTestEmail(request.authUser!.id, contactId) };
    },
  });
};

const PING_TOKEN = /^[A-Za-z0-9_-]{20,64}$/;

/** Public: the plug has no login, the secret token says which one it is */
export const homeMonitorPingRoutes: FastifyPluginAsync = async (fastify) => {
  fastify.get<{ Params: { token: string } }>('/ping/:token', {
    // Every plug calls once a minute, and the address holds a secret: keep it out of the logs
    logLevel: 'warn',
    schema: { tags, summary: 'A plug says it is powered and online' },
    handler: async (request, reply) => {
      const { token } = request.params;
      const known = PING_TOKEN.test(token) && (await homeMonitorService.recordPing(token));
      return reply
        .status(known ? 200 : 404)
        .header('cache-control', 'no-store')
        .type('text/plain; charset=utf-8')
        .send(known ? 'ok' : 'unknown');
    },
  });
};
