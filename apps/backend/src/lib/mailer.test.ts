import { afterEach, describe, expect, it, vi } from 'vitest';
import { resetMailerForTests, sendMail } from './mailer.js';

const message = { to: 'fra@gmail.com', subject: 'Invito', text: 'ciao', html: '<p>ciao</p>', replyTo: 'dan@gmail.com', fromName: 'Daniele' };

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  resetMailerForTests();
});

describe('sendMail', () => {
  it('reports NOT_CONFIGURED without any provider', async () => {
    vi.stubEnv('BREVO_API_KEY', '');
    vi.stubEnv('SMTP_HOST', '');
    expect(await sendMail(message)).toEqual({ status: 'NOT_CONFIGURED' });
  });

  it('sends through the Brevo HTTP API when a key is set', async () => {
    vi.stubEnv('BREVO_API_KEY', 'key-123');
    vi.stubEnv('MAIL_FROM', 'dan@gmail.com');
    const fetchMock = vi.fn().mockResolvedValue(new Response('{"messageId":"x"}', { status: 201 }));
    vi.stubGlobal('fetch', fetchMock);

    expect(await sendMail(message)).toEqual({ status: 'SENT' });
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe('https://api.brevo.com/v3/smtp/email');
    expect(init.headers['api-key']).toBe('key-123');
    expect(JSON.parse(init.body)).toMatchObject({
      sender: { email: 'dan@gmail.com', name: 'Daniele' },
      to: [{ email: 'fra@gmail.com' }],
      replyTo: { email: 'dan@gmail.com' },
      subject: 'Invito',
    });
  });

  it('attaches a calendar invitation as an .ics file on Brevo', async () => {
    vi.stubEnv('BREVO_API_KEY', 'key-123');
    vi.stubEnv('MAIL_FROM', 'dan@gmail.com');
    const fetchMock = vi.fn().mockResolvedValue(new Response('{}', { status: 201 }));
    vi.stubGlobal('fetch', fetchMock);

    const content = 'BEGIN:VCALENDAR\r\nMETHOD:REQUEST\r\nEND:VCALENDAR\r\n';
    await sendMail({ ...message, calendar: { method: 'REQUEST', content, filename: 'invito.ics' } });
    const body = JSON.parse(fetchMock.mock.calls[0][1].body);
    expect(body.attachment).toEqual([{ name: 'invito.ics', content: Buffer.from(content).toString('base64') }]);
  });

  it('reports FAILED when Brevo refuses', async () => {
    vi.stubEnv('BREVO_API_KEY', 'key-123');
    vi.stubEnv('MAIL_FROM', 'dan@gmail.com');
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue(
        new Response('{"code":"unauthorized","message":"We have detected you are using an unrecognised IP address"}', { status: 401 })
      )
    );
    vi.spyOn(console, 'error').mockImplementation(() => {});
    expect(await sendMail(message)).toEqual({
      status: 'FAILED',
      error: 'Brevo 401: We have detected you are using an unrecognised IP address',
    });
  });

  it('explains a missing sender', async () => {
    vi.stubEnv('BREVO_API_KEY', 'key-123');
    vi.stubEnv('MAIL_FROM', '');
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const result = await sendMail(message);
    expect(result.status).toBe('FAILED');
    expect(result.error).toContain('MAIL_FROM');
  });
});
