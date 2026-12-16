/**
 * iCalendar (RFC 5545) invitations for shared calendar events, so that Gmail,
 * Google Calendar and the iPhone calendar add the event and alert on the phone.
 *
 * Events are stored as local Italian dates and "HH:mm" times, so timed events
 * are written in Europe/Rome.
 */

export const ICS_TIMEZONE = 'Europe/Rome';

/** Minutes before a timed event that the phone alerts */
export const ICS_ALARM_MINUTES = 30;

export type IcsMethod = 'REQUEST' | 'CANCEL';

export interface IcsEventInput {
  /** Event id: the same UID across create, updates and cancel */
  id: string;
  title: string;
  notes: string | null;
  /** yyyy-MM-dd */
  date: string;
  endDate: string | null;
  /** HH:mm, null for an all-day event */
  startTime: string | null;
  endTime: string | null;
  /** Grows with every change so calendars replace the older copy */
  sequence: number;
  /** When this version was written (DTSTAMP) */
  stamp: Date;
  organizer: { name: string; email: string };
  attendee: { name: string; email: string };
  calendarName: string;
  link: string;
}

/** Start and end in iCalendar form: dates for all-day events, local Rome times otherwise */
export interface IcsSpan {
  allDay: boolean;
  /** yyyyMMdd or yyyyMMddTHHmmss */
  start: string;
  /** Exclusive end */
  end: string;
}

const compactDate = (date: string) => date.replace(/-/g, '');

/** Naive local date-time arithmetic: the result is still wall-clock time in Rome */
function shift(date: string, time: string, minutes: number): string {
  const d = new Date(`${date}T${time}:00Z`);
  d.setUTCMinutes(d.getUTCMinutes() + minutes);
  return d.toISOString().slice(0, 19).replace(/[-:]/g, '');
}

export function eventSpan(event: Pick<IcsEventInput, 'date' | 'endDate' | 'startTime' | 'endTime'>): IcsSpan {
  const lastDay = event.endDate ?? event.date;
  if (!event.startTime) {
    // DTEND of an all-day event is the day after the last one
    return { allDay: true, start: compactDate(event.date), end: shift(lastDay, '00:00', 24 * 60).slice(0, 8) };
  }
  const start = shift(event.date, event.startTime, 0);
  let end: string;
  if (event.endTime) end = shift(lastDay, event.endTime, 0);
  else if (event.endDate) end = shift(lastDay, '00:00', 24 * 60);
  else end = shift(event.date, event.startTime, 60);
  return { allDay: false, start, end };
}

/** Escape TEXT values (RFC 5545 3.3.11) */
export function escapeIcsText(value: string): string {
  return value.replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/\r?\n/g, '\\n');
}

/** Fold lines longer than 75 octets, never splitting a UTF-8 character */
export function foldIcsLine(line: string): string {
  const parts: string[] = [];
  let current = '';
  let bytes = 0;
  for (const char of line) {
    const size = Buffer.byteLength(char);
    const limit = parts.length === 0 ? 75 : 74; // continuation lines start with a space
    if (bytes + size > limit) {
      parts.push(current);
      current = '';
      bytes = 0;
    }
    current += char;
    bytes += size;
  }
  parts.push(current);
  return parts.join('\r\n ');
}

const utcStamp = (date: Date) => date.toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '');
const quoteParam = (value: string) => `"${value.replace(/"/g, "'")}"`;

const VTIMEZONE_ROME = [
  'BEGIN:VTIMEZONE',
  `TZID:${ICS_TIMEZONE}`,
  'BEGIN:DAYLIGHT',
  'TZOFFSETFROM:+0100',
  'TZOFFSETTO:+0200',
  'TZNAME:CEST',
  'DTSTART:19700329T020000',
  'RRULE:FREQ=YEARLY;BYMONTH=3;BYDAY=-1SU',
  'END:DAYLIGHT',
  'BEGIN:STANDARD',
  'TZOFFSETFROM:+0200',
  'TZOFFSETTO:+0100',
  'TZNAME:CET',
  'DTSTART:19701025T030000',
  'RRULE:FREQ=YEARLY;BYMONTH=10;BYDAY=-1SU',
  'END:STANDARD',
  'END:VTIMEZONE',
];

export function eventUid(eventId: string): string {
  return `${eventId}@tracking-me.calendario`;
}

type VeventInput = Pick<IcsEventInput, 'id' | 'title' | 'notes' | 'date' | 'endDate' | 'startTime' | 'endTime' | 'sequence' | 'stamp' | 'calendarName' | 'link'>;

function veventLines(
  event: VeventInput,
  options: { cancelled?: boolean; organizer?: IcsEventInput['organizer']; attendee?: IcsEventInput['attendee'] } = {}
): string[] {
  const span = eventSpan(event);
  const when = (name: 'DTSTART' | 'DTEND', value: string) =>
    span.allDay ? `${name};VALUE=DATE:${value}` : `${name};TZID=${ICS_TIMEZONE}:${value}`;
  const description = [event.notes, `Calendario "${event.calendarName}": ${event.link}`].filter(Boolean).join('\n\n');
  return [
    'BEGIN:VEVENT',
    `UID:${eventUid(event.id)}`,
    `SEQUENCE:${event.sequence}`,
    `DTSTAMP:${utcStamp(event.stamp)}`,
    when('DTSTART', span.start),
    when('DTEND', span.end),
    `SUMMARY:${escapeIcsText(event.title)}`,
    `DESCRIPTION:${escapeIcsText(description)}`,
    `URL:${event.link}`,
    ...(options.organizer
      ? [`ORGANIZER;CN=${quoteParam(options.organizer.name)}:mailto:${options.organizer.email}`]
      : []),
    ...(options.attendee
      ? [
          `ATTENDEE;CN=${quoteParam(options.attendee.name)};ROLE=REQ-PARTICIPANT;PARTSTAT=${
            options.cancelled ? 'DECLINED' : 'ACCEPTED'
          };RSVP=FALSE:mailto:${options.attendee.email}`,
        ]
      : []),
    `STATUS:${options.cancelled ? 'CANCELLED' : 'CONFIRMED'}`,
    'TRANSP:OPAQUE',
    ...(options.cancelled
      ? []
      : [
          'BEGIN:VALARM',
          'ACTION:DISPLAY',
          `DESCRIPTION:${escapeIcsText(event.title)}`,
          // Timed: 30 minutes before; all-day: 9:00 the day before
          `TRIGGER:${span.allDay ? '-PT15H' : `-PT${ICS_ALARM_MINUTES}M`}`,
          'END:VALARM',
        ]),
    'END:VEVENT',
  ];
}

const finish = (lines: string[]) => lines.map(foldIcsLine).join('\r\n') + '\r\n';
const header = (method: string) => [
  'BEGIN:VCALENDAR',
  'PRODID:-//Tracking Me//Calendario condiviso//IT',
  'VERSION:2.0',
  'CALSCALE:GREGORIAN',
  `METHOD:${method}`,
];

/** A whole VCALENDAR for one recipient, CRLF line endings */
export function buildEventIcs(method: IcsMethod, event: IcsEventInput): string {
  const cancelled = method === 'CANCEL';
  return finish([
    ...header(method),
    ...(eventSpan(event).allDay ? [] : VTIMEZONE_ROME),
    ...veventLines(event, { cancelled, organizer: event.organizer, attendee: event.attendee }),
    'END:VCALENDAR',
  ]);
}

/** Subscription feed of a whole calendar, read and refreshed by phone calendars */
export function buildFeedIcs(calendarName: string, events: VeventInput[]): string {
  return finish([
    ...header('PUBLISH'),
    `X-WR-CALNAME:${escapeIcsText(calendarName)}`,
    `X-WR-TIMEZONE:${ICS_TIMEZONE}`,
    // Hints for how often to check again (Apple honours them, Google polls on its own schedule)
    'REFRESH-INTERVAL;VALUE=DURATION:PT1H',
    'X-PUBLISHED-TTL:PT1H',
    ...VTIMEZONE_ROME,
    ...events.flatMap((event) => veventLines(event)),
    'END:VCALENDAR',
  ]);
}

/** One-tap "add to Google Calendar" link, for when the mail app does not read the invite */
export function googleCalendarLink(event: Pick<IcsEventInput, 'title' | 'notes' | 'date' | 'endDate' | 'startTime' | 'endTime' | 'link'>): string {
  const span = eventSpan(event);
  const params = new URLSearchParams({
    action: 'TEMPLATE',
    text: event.title,
    dates: `${span.start}/${span.end}`,
    details: [event.notes, event.link].filter(Boolean).join('\n\n'),
  });
  if (!span.allDay) params.set('ctz', ICS_TIMEZONE);
  return `https://calendar.google.com/calendar/render?${params.toString()}`;
}
