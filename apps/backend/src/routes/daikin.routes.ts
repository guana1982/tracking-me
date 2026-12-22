import type { FastifyPluginAsync } from 'fastify';
import { updateDaikinSettingsSchema, updateDaikinUnitSchema } from '@budget/shared';
import { daikinReturnUrl, daikinService } from '../services/daikin.service.js';
import { apiBaseUrl } from './shared-calendar.routes.js';

const tags = ['Daikin'];
type UnitParams = { Params: { unitId: string } };

export const daikinRoutes: FastifyPluginAsync = async (fastify) => {
  fastify.get('/', {
    schema: { tags, summary: 'Air conditioners as last read from Daikin, with the API budget' },
    handler: async (request) => ({
      success: true,
      data: await daikinService.get(request.authUser!.id, apiBaseUrl(request)),
    }),
  });

  fastify.post('/connect', {
    schema: { tags, summary: 'Daikin sign-in address to send the browser to' },
    handler: async (request) => ({
      success: true,
      data: { url: daikinService.connectUrl(request.authUser!.id, apiBaseUrl(request)) },
    }),
  });

  fastify.post('/refresh', {
    schema: { tags, summary: 'Read the units now (one API call)' },
    handler: async (request) => {
      await daikinService.refreshNow(request.authUser!.id);
      return { success: true };
    },
  });

  fastify.patch<UnitParams>('/units/:unitId', {
    schema: { tags, summary: 'Switch a unit on or off, change mode or temperature (one call per change)' },
    handler: async (request) => {
      const change = updateDaikinUnitSchema.parse(request.body);
      await daikinService.updateUnit(request.authUser!.id, request.params.unitId, change);
      return { success: true };
    },
  });

  fastify.put('/settings', {
    schema: { tags, summary: 'Change the "left on" email' },
    handler: async (request) => {
      await daikinService.updateSettings(request.authUser!.id, updateDaikinSettingsSchema.parse(request.body));
      return { success: true };
    },
  });

  fastify.delete('/', {
    schema: { tags, summary: 'Forget the Daikin account and its units' },
    handler: async (request) => {
      await daikinService.disconnect(request.authUser!.id);
      return { success: true };
    },
  });
};

/** Public: Daikin sends the browser back here after sign-in; the signed state says who it is */
export const daikinCallbackRoutes: FastifyPluginAsync = async (fastify) => {
  fastify.get<{ Querystring: { code?: string; state?: string; error?: string } }>('/callback', {
    // The address holds a one-time code: keep it out of the logs
    logLevel: 'warn',
    schema: { tags, summary: 'OAuth redirect from Daikin' },
    handler: async (request, reply) => {
      const pick = (v: unknown) => (typeof v === 'string' && v.length <= 4096 ? v : undefined);
      const { code, state, error } = request.query;
      let target: string;
      try {
        target = await daikinService.handleCallback(
          { code: pick(code), state: pick(state), error: pick(error) },
          apiBaseUrl(request)
        );
      } catch (err) {
        request.log.error(err, 'Daikin callback failed');
        target = daikinReturnUrl('error', 'Qualcosa è andato storto, riprova');
      }
      return reply.header('cache-control', 'no-store').redirect(target);
    },
  });
};
