import { escapeHtml } from './tricount-invite.js';

export function sharedCalendarLink(frontendUrl: string, calendarId: string): string {
  return `${frontendUrl.replace(/\/+$/, '')}/calendario/${encodeURIComponent(calendarId)}`;
}

const MONTHS = ['gen', 'feb', 'mar', 'apr', 'mag', 'giu', 'lug', 'ago', 'set', 'ott', 'nov', 'dic'];
const WEEKDAYS = ['dom', 'lun', 'mar', 'mer', 'gio', 'ven', 'sab'];

/** "sab 20 dic" from yyyy-MM-dd, without depending on the server's locale data */
export function formatEventDay(date: string): string {
  const d = new Date(`${date}T00:00:00Z`);
  return `${WEEKDAYS[d.getUTCDay()]} ${d.getUTCDate()} ${MONTHS[d.getUTCMonth()]}`;
}

export interface EventWhen {
  date: string;
  endDate: string | null;
  startTime: string | null;
  endTime: string | null;
}

/** "sab 20 dic, 20:00–22:00", "sab 20 dic (tutto il giorno)", "sab 20 dic → lun 22 dic" */
export function describeEventWhen(event: EventWhen): string {
  const first = formatEventDay(event.date);
  if (event.endDate) {
    const start = event.startTime ? `${first} ${event.startTime}` : first;
    return `${start} → ${formatEventDay(event.endDate)}${event.endTime ? ` ${event.endTime}` : ''}`;
  }
  if (!event.startTime) return `${first} (tutto il giorno)`;
  return `${first}, ${event.startTime}${event.endTime ? `–${event.endTime}` : ''}`;
}

interface NotifiableMember {
  email: string | null;
  userId: string | null;
  emailNotifications: boolean;
}

/** Everyone with an email who did not add the event and has not turned the emails off */
export function eventEmailRecipients<T extends NotifiableMember>(members: T[], authorUserId: string): T[] {
  return members.filter((m) => m.email && m.emailNotifications && m.userId !== authorUserId);
}

const shell = (body: string) => `<!doctype html>
<html lang="it"><body style="margin:0;padding:24px;background:#f8fafc;font-family:-apple-system,Segoe UI,Roboto,Helvetica,Arial,sans-serif;color:#0f172a">
  <div style="max-width:480px;margin:0 auto;background:#ffffff;border:1px solid #e2e8f0;border-radius:16px;padding:28px">
${body}
  </div>
</body></html>`;

const button = (link: string) =>
  `<p style="margin:20px 0 24px"><a href="${link}" style="display:inline-block;background:#0f172a;color:#ffffff;text-decoration:none;padding:12px 20px;border-radius:12px;font-weight:600">Apri il calendario</a></p>`;

export interface CalendarInviteEmailInput {
  inviterName: string;
  inviteeName: string;
  inviteeEmail: string;
  calendarName: string;
  link: string;
}

export function buildCalendarInviteEmail(input: CalendarInviteEmailInput): { subject: string; text: string; html: string } {
  const subject = `${input.inviterName} ti ha invitato al calendario "${input.calendarName}"`;
  const text = [
    `Ciao ${input.inviteeName},`,
    '',
    `${input.inviterName} ti ha aggiunto al calendario condiviso "${input.calendarName}".`,
    '',
    `Apri il calendario: ${input.link}`,
    '',
    `Entra con "Accedi con Google" usando questo account: ${input.inviteeEmail}.`,
    'Vedrai gli eventi di tutti e potrai aggiungerne di nuovi.',
  ].join('\n');
  const e = {
    inviter: escapeHtml(input.inviterName),
    invitee: escapeHtml(input.inviteeName),
    email: escapeHtml(input.inviteeEmail),
    calendar: escapeHtml(input.calendarName),
    link: escapeHtml(input.link),
  };
  const html = shell(`    <p style="margin:0 0 12px;font-size:16px">Ciao ${e.invitee},</p>
    <p style="margin:0 0 4px;font-size:16px;line-height:1.5"><strong>${e.inviter}</strong> ti ha aggiunto al calendario condiviso <strong>${e.calendar}</strong>.</p>
    ${button(e.link)}
    <p style="margin:0 0 8px;font-size:14px;color:#475569;line-height:1.5">Entra con <em>Accedi con Google</em> usando questo account: <strong>${e.email}</strong>.</p>
    <p style="margin:0;font-size:13px;color:#94a3b8;line-height:1.5">Se il pulsante non funziona, copia questo link: <br><a href="${e.link}" style="color:#0284c7">${e.link}</a></p>`);
  return { subject, text, html };
}

export interface CalendarEventEmailInput extends EventWhen {
  authorName: string;
  recipientName: string;
  calendarName: string;
  title: string;
  notes: string | null;
  link: string;
}

/** "Fra ha aggiunto Cena dai nonni · sab 20 dic, 20:00 · Famiglia" */
export function buildCalendarEventEmail(input: CalendarEventEmailInput): { subject: string; text: string; html: string } {
  const when = describeEventWhen(input);
  const headline = `${input.authorName} ha aggiunto ${input.title}`;
  const subject = `${headline} · ${when} · ${input.calendarName}`;
  const optOut = 'Non vuoi più queste email? Disattivale in Persone, nella pagina del calendario.';
  const text = [
    `Ciao ${input.recipientName},`,
    '',
    `${headline} nel calendario "${input.calendarName}".`,
    `Quando: ${when}`,
    ...(input.notes ? [`Note: ${input.notes}`] : []),
    '',
    `Apri il calendario: ${input.link}`,
    '',
    optOut,
  ].join('\n');
  const e = {
    recipient: escapeHtml(input.recipientName),
    headline: escapeHtml(headline),
    calendar: escapeHtml(input.calendarName),
    when: escapeHtml(when),
    notes: input.notes ? escapeHtml(input.notes) : null,
    link: escapeHtml(input.link),
  };
  const html = shell(`    <p style="margin:0 0 12px;font-size:16px">Ciao ${e.recipient},</p>
    <p style="margin:0 0 16px;font-size:16px;line-height:1.5"><strong>${e.headline}</strong> nel calendario <strong>${e.calendar}</strong>.</p>
    <p style="margin:0 0 6px;font-size:15px;color:#334155">Quando: ${e.when}</p>
    ${e.notes ? `<p style="margin:0 0 6px;font-size:15px;color:#334155;white-space:pre-line">Note: ${e.notes}</p>` : ''}
    ${button(e.link)}
    <p style="margin:0;font-size:13px;color:#94a3b8;line-height:1.5">${escapeHtml(optOut)}</p>`);
  return { subject, text, html };
}
