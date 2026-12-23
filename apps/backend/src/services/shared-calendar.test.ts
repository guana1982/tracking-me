import { describe, expect, it } from 'vitest';
import { sharedCalendarEventInputSchema, sharedCalendarRangeSchema } from '@budget/shared';
import {
  buildCalendarEventEmail,
  buildCalendarInviteEmail,
  describeEventWhen,
  eventEmailRecipients,
  sharedCalendarLink,
} from './shared-calendar-mail.js';

describe('sharedCalendarEventInputSchema', () => {
  const base = { title: '  Cena dai nonni ', date: '2026-12-20' };

  it('defaults to a blue all-day event and trims the title', () => {
    expect(sharedCalendarEventInputSchema.parse(base)).toEqual({
      title: 'Cena dai nonni',
      date: '2026-12-20',
      endDate: null,
      startTime: null,
      endTime: null,
      color: 'blue',
      notes: null,
    });
  });

  it('drops an end time without a start time and a last day equal to the first', () => {
    const parsed = sharedCalendarEventInputSchema.parse({ ...base, endDate: '2026-12-20', endTime: '22:00' });
    expect(parsed.endDate).toBeNull();
    expect(parsed.endTime).toBeNull();
  });

  it('rejects an end before the start', () => {
    expect(sharedCalendarEventInputSchema.safeParse({ ...base, endDate: '2026-12-19' }).success).toBe(false);
    expect(
      sharedCalendarEventInputSchema.safeParse({ ...base, startTime: '20:00', endTime: '19:00' }).success
    ).toBe(false);
  });

  it('accepts a multi-day event up to the limit', () => {
    expect(sharedCalendarEventInputSchema.safeParse({ ...base, endDate: '2026-12-27' }).success).toBe(true);
    expect(sharedCalendarEventInputSchema.safeParse({ ...base, endDate: '2027-06-01' }).success).toBe(false);
  });

  it('rejects malformed dates, times and colours', () => {
    expect(sharedCalendarEventInputSchema.safeParse({ ...base, date: '20/12/2026' }).success).toBe(false);
    expect(sharedCalendarEventInputSchema.safeParse({ ...base, startTime: '25:00' }).success).toBe(false);
    expect(sharedCalendarEventInputSchema.safeParse({ ...base, color: 'pink' }).success).toBe(false);
  });
});

describe('sharedCalendarRangeSchema', () => {
  it('takes a month grid and refuses reversed or huge ranges', () => {
    expect(sharedCalendarRangeSchema.safeParse({ from: '2026-11-30', to: '2027-01-03' }).success).toBe(true);
    expect(sharedCalendarRangeSchema.safeParse({ from: '2027-01-03', to: '2026-11-30' }).success).toBe(false);
    expect(sharedCalendarRangeSchema.safeParse({ from: '2026-01-01', to: '2026-12-31' }).success).toBe(false);
  });
});

describe('shared calendar emails', () => {
  it('links straight to the calendar', () => {
    expect(sharedCalendarLink('https://app.example.com/', 'abc')).toBe('https://app.example.com/calendario/abc');
  });

  it('describes when an event happens in Italian', () => {
    expect(describeEventWhen({ date: '2026-12-20', endDate: null, startTime: null, endTime: null })).toBe(
      'dom 20 dic (tutto il giorno)'
    );
    expect(describeEventWhen({ date: '2026-12-19', endDate: null, startTime: '20:00', endTime: '22:30' })).toBe(
      'sab 19 dic, 20:00–22:30'
    );
    expect(describeEventWhen({ date: '2026-12-24', endDate: '2026-12-27', startTime: null, endTime: null })).toBe(
      'gio 24 dic → dom 27 dic'
    );
  });

  it('invites with the inviter, the calendar and the Google account, escaping HTML', () => {
    const mail = buildCalendarInviteEmail({
      inviterName: 'Daniele',
      inviteeName: 'Fra',
      inviteeEmail: 'fra@gmail.com',
      calendarName: 'Casa <3',
      link: 'https://app.example.com/calendario/abc',
    });
    expect(mail.subject).toBe('Daniele ti ha invitato al calendario "Casa <3"');
    expect(mail.text).toContain('fra@gmail.com');
    expect(mail.html).toContain('Casa &lt;3');
    expect(mail.html).not.toContain('Casa <3');
  });

  it('announces a new event with when and notes', () => {
    const mail = buildCalendarEventEmail({
      authorName: 'Fra',
      recipientName: 'Daniele',
      calendarName: 'Famiglia',
      title: 'Cena dai nonni',
      notes: 'Porta il dolce',
      date: '2026-12-19',
      endDate: null,
      startTime: '20:00',
      endTime: null,
      link: 'https://app.example.com/calendario/abc',
    });
    expect(mail.subject).toBe('Fra ha aggiunto Cena dai nonni · sab 19 dic, 20:00 · Famiglia');
    expect(mail.text).toContain('Note: Porta il dolce');
  });

  it('emails everyone else with an address who kept notifications on', () => {
    const members = [
      { id: 'a', email: 'me@x.it', userId: 'u1', emailNotifications: true },
      { id: 'b', email: 'fra@x.it', userId: 'u2', emailNotifications: true },
      { id: 'c', email: 'off@x.it', userId: 'u3', emailNotifications: false },
      { id: 'd', email: 'pending@x.it', userId: null, emailNotifications: true },
    ];
    expect(eventEmailRecipients(members, 'u1').map((m) => m.id)).toEqual(['b', 'd']);
  });
});

describe('feedLinks', () => {
  it('builds the https, webcal and Google subscribe links from the API origin', async () => {
    const { feedLinks } = await import('./shared-calendar.service.js');
    const links = feedLinks('https://api.example.com/', 'tok_123');
    expect(links.url).toBe('https://api.example.com/ical/calendario/tok_123.ics');
    expect(links.webcalUrl).toBe('webcal://api.example.com/ical/calendario/tok_123.ics');
    expect(new URL(links.googleUrl).searchParams.get('cid')).toBe(links.webcalUrl);
  });
});
