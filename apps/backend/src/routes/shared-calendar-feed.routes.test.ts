import Fastify from 'fastify';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { sharedCalendarService } from '../services/shared-calendar.service.js';
import { apiBaseUrl, sharedCalendarFeedRoutes } from './shared-calendar.routes.js';

const token = 'A'.repeat(32);

async function app() {
  const fastify = Fastify();
  await fastify.register(sharedCalendarFeedRoutes, { prefix: '/ical' });
  return fastify;
}

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
});

describe('public iCal feed', () => {
  it('serves the calendar as text/calendar for a known token', async () => {
    const render = vi.spyOn(sharedCalendarService, 'renderFeed').mockResolvedValue('BEGIN:VCALENDAR\r\nEND:VCALENDAR\r\n');
    const res = await (await app()).inject({ url: `/ical/calendario/${token}.ics` });
    expect(res.statusCode).toBe(200);
    expect(res.headers['content-type']).toContain('text/calendar');
    expect(res.body).toContain('BEGIN:VCALENDAR');
    expect(render).toHaveBeenCalledWith(token);
  });

  it('answers 404 for unknown or malformed tokens without touching the database for the latter', async () => {
    const render = vi.spyOn(sharedCalendarService, 'renderFeed').mockResolvedValue(null);
    const fastify = await app();
    expect((await fastify.inject({ url: `/ical/calendario/${token}.ics` })).statusCode).toBe(404);
    expect((await fastify.inject({ url: '/ical/calendario/short.ics' })).statusCode).toBe(404);
    expect((await fastify.inject({ url: `/ical/calendario/${token}.txt` })).statusCode).toBe(404);
    expect(render).toHaveBeenCalledTimes(1);
  });
});

describe('apiBaseUrl', () => {
  it('prefers the forwarded https origin, or PUBLIC_API_URL when set', async () => {
    const fastify = Fastify();
    fastify.get('/x', async (request) => apiBaseUrl(request));
    const res = await fastify.inject({
      url: '/x',
      headers: { host: 'internal:3001', 'x-forwarded-proto': 'https', 'x-forwarded-host': 'api.example.com' },
    });
    expect(res.body).toBe('https://api.example.com');
    vi.stubEnv('PUBLIC_API_URL', 'https://backend.example.com/');
    expect((await fastify.inject({ url: '/x' })).body).toBe('https://backend.example.com');
  });
});
