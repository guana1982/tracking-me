import { describe, expect, it } from 'vitest';
import { buildEventIcs, escapeIcsText, eventSpan, foldIcsLine, googleCalendarLink } from './shared-calendar-ics.js';
import { buildCalendarEventEmail } from './shared-calendar-mail.js';

const base = {
  id: 'evt1',
  title: 'Cena dai nonni, con dolce',
  notes: 'Porta il tiramisù;\ngrazie',
  date: '2026-12-19',
  endDate: null,
  startTime: '20:00',
  endTime: null,
  sequence: 3,
  stamp: new Date('2026-12-16T13:00:00.000Z'),
  organizer: { name: 'Fra', email: 'fra@example.com' },
  attendee: { name: 'Daniele', email: 'dani@example.com' },
  calendarName: 'Famiglia',
  link: 'https://app.example.com/calendario/c1',
};

const unfold = (ics: string) => ics.replace(/\r\n /g, '');

describe('eventSpan', () => {
  it('gives a timed event one hour when it has no end', () => {
    expect(eventSpan(base)).toEqual({ allDay: false, start: '20261219T200000', end: '20261219T210000' });
  });

  it('crosses midnight when the default hour runs over', () => {
    expect(eventSpan({ ...base, startTime: '23:30' }).end).toBe('20261220T003000');
  });

  it('ends all-day events the day after the last one, across months and years', () => {
    expect(eventSpan({ ...base, startTime: null })).toEqual({ allDay: true, start: '20261219', end: '20261220' });
    expect(eventSpan({ ...base, startTime: null, endDate: '2026-12-31' }).end).toBe('20270101');
  });

  it('uses the end time on the last day of a multi-day timed event', () => {
    expect(eventSpan({ ...base, endDate: '2026-12-21', endTime: '10:15' })).toEqual({
      allDay: false,
      start: '20261219T200000',
      end: '20261221T101500',
    });
  });
});

describe('buildEventIcs', () => {
  it('writes an invitation with a stable UID, Rome time and a 30 minute alarm', () => {
    const ics = buildEventIcs('REQUEST', base);
    const text = unfold(ics);
    expect(ics.endsWith('\r\n')).toBe(true);
    expect(ics.split('\r\n').every((line) => Buffer.byteLength(line) <= 75)).toBe(true);
    expect(text).toContain('METHOD:REQUEST');
    expect(text).toContain('UID:evt1@tracking-me.calendario');
    expect(text).toContain('SEQUENCE:3');
    expect(text).toContain('DTSTAMP:20261216T130000Z');
    expect(text).toContain('BEGIN:VTIMEZONE');
    expect(text).toContain('DTSTART;TZID=Europe/Rome:20261219T200000');
    expect(text).toContain('DTEND;TZID=Europe/Rome:20261219T210000');
    expect(text).toContain('SUMMARY:Cena dai nonni\\, con dolce');
    expect(text).toContain('DESCRIPTION:Porta il tiramisù\\;\\ngrazie');
    expect(text).toContain('ORGANIZER;CN="Fra":mailto:fra@example.com');
    expect(text).toContain('mailto:dani@example.com');
    expect(text).toContain('TRIGGER:-PT30M');
    expect(text).toContain('STATUS:CONFIRMED');
  });

  it('writes all-day events as dates, with the alarm the morning before', () => {
    const text = unfold(buildEventIcs('REQUEST', { ...base, startTime: null }));
    expect(text).toContain('DTSTART;VALUE=DATE:20261219');
    expect(text).toContain('DTEND;VALUE=DATE:20261220');
    expect(text).not.toContain('VTIMEZONE');
    expect(text).toContain('TRIGGER:-PT15H');
  });

  it('cancels with the same UID and no alarm', () => {
    const text = unfold(buildEventIcs('CANCEL', { ...base, sequence: 9 }));
    expect(text).toContain('METHOD:CANCEL');
    expect(text).toContain('STATUS:CANCELLED');
    expect(text).toContain('UID:evt1@tracking-me.calendario');
    expect(text).toContain('SEQUENCE:9');
    expect(text).not.toContain('VALARM');
  });
});

describe('ics helpers', () => {
  it('escapes text values', () => {
    expect(escapeIcsText('a\\b;c,d\ne')).toBe('a\\\\b\\;c\\,d\\ne');
  });

  it('folds long lines without splitting accented letters', () => {
    const folded = foldIcsLine(`SUMMARY:${'è'.repeat(80)}`);
    const lines = folded.split('\r\n');
    expect(lines.length).toBeGreaterThan(1);
    expect(lines.every((line) => Buffer.byteLength(line) <= 75)).toBe(true);
    expect(folded.replace(/\r\n /g, '')).toBe(`SUMMARY:${'è'.repeat(80)}`);
  });

  it('builds a Google Calendar link in Rome time', () => {
    const url = new URL(googleCalendarLink(base));
    expect(url.hostname).toBe('calendar.google.com');
    expect(url.searchParams.get('dates')).toBe('20261219T200000/20261219T210000');
    expect(url.searchParams.get('ctz')).toBe('Europe/Rome');
    expect(url.searchParams.get('text')).toBe(base.title);
  });
});

describe('event emails by action', () => {
  const input = {
    authorName: 'Fra',
    recipientName: 'Daniele',
    calendarName: 'Famiglia',
    title: 'Cena',
    notes: null,
    date: '2026-12-19',
    endDate: null,
    startTime: '20:00',
    endTime: null,
    link: 'https://app.example.com/calendario/c1',
    googleCalendarLink: 'https://calendar.google.com/calendar/render?action=TEMPLATE&text=Cena',
  };

  it('says what changed and offers Google Calendar for new and edited events', () => {
    expect(buildCalendarEventEmail({ ...input, action: 'updated' }).subject).toBe(
      'Fra ha modificato Cena · sab 19 dic, 20:00 · Famiglia'
    );
    const created = buildCalendarEventEmail(input);
    expect(created.html).toContain('Aggiungi a Google Calendar');
    expect(created.text).toContain('calendario del telefono');
  });

  it('announces a cancellation without the add link', () => {
    const mail = buildCalendarEventEmail({ ...input, action: 'deleted' });
    expect(mail.subject.startsWith('Fra ha annullato Cena')).toBe(true);
    expect(mail.html).not.toContain('Aggiungi a Google Calendar');
  });
});

describe('buildFeedIcs', () => {
  it('publishes every event with its alarm under the calendar name', async () => {
    const { buildFeedIcs } = await import('./shared-calendar-ics.js');
    const text = unfold(
      buildFeedIcs('Famiglia, casa', [base, { ...base, id: 'evt2', startTime: null, endDate: '2026-12-21' }])
    );
    expect(text).toContain('METHOD:PUBLISH');
    expect(text).toContain('X-WR-CALNAME:Famiglia\\, casa');
    expect(text).toContain('REFRESH-INTERVAL;VALUE=DURATION:PT1H');
    expect(text.match(/BEGIN:VEVENT/g)).toHaveLength(2);
    expect(text.match(/BEGIN:VALARM/g)).toHaveLength(2);
    expect(text).toContain('UID:evt2@tracking-me.calendario');
    expect(text).toContain('DTEND;VALUE=DATE:20261222');
    expect(text).not.toContain('ORGANIZER');
    expect(text).not.toContain('ATTENDEE');
  });
});
