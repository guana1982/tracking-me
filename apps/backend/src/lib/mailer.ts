import nodemailer, { type Transporter } from 'nodemailer';

/**
 * Outgoing email. Two transports, first configured wins:
 *
 * 1. Brevo HTTP API (BREVO_API_KEY + MAIL_FROM, a sender verified in Brevo).
 *    Works on hosts that block outbound SMTP, like Railway below the Pro plan.
 * 2. SMTP (SMTP_HOST, SMTP_PORT, SMTP_USER, SMTP_PASS, optional MAIL_FROM),
 *    e.g. Gmail with an app password where SMTP ports are open.
 *
 * Without either every send reports NOT_CONFIGURED and the caller falls back to a link.
 */
let transporter: Transporter | null | undefined;

function getSmtpTransporter(): Transporter | null {
  if (transporter !== undefined) return transporter;
  const { SMTP_HOST, SMTP_PORT, SMTP_USER, SMTP_PASS } = process.env;
  if (!SMTP_HOST || !SMTP_USER || !SMTP_PASS) {
    transporter = null;
    return null;
  }
  const port = Number(SMTP_PORT) || 465;
  transporter = nodemailer.createTransport({
    host: SMTP_HOST,
    port,
    secure: port === 465,
    // Google shows app passwords as "abcd efgh ijkl mnop": the spaces are not part of it
    auth: { user: SMTP_USER, pass: SMTP_PASS.replace(/\s+/g, '') },
    // A blocked port otherwise hangs the request for minutes
    connectionTimeout: 10_000,
    greetingTimeout: 10_000,
    socketTimeout: 20_000,
  });
  return transporter;
}

export interface MailMessage {
  to: string;
  subject: string;
  text: string;
  html: string;
  replyTo?: string;
  fromName?: string;
  /** Calendar invitation: Gmail, Google Calendar and iPhone read it and add the event */
  calendar?: { method: 'REQUEST' | 'CANCEL'; content: string; filename: string };
}

export type MailStatus = 'SENT' | 'NOT_CONFIGURED' | 'FAILED';

/** error: the provider's reason when FAILED, safe to show to the inviter (no secrets) */
export interface MailResult {
  status: MailStatus;
  error?: string;
}

const failed = (error: string): MailResult => {
  console.error(`Email send failed: ${error}`);
  return { status: 'FAILED', error };
};

/** Brevo answers errors as { code, message }: keep the message, fall back to the raw body */
function brevoError(status: number, body: string): string {
  try {
    const parsed = JSON.parse(body) as { message?: string; code?: string };
    if (parsed.message) return `Brevo ${status}: ${parsed.message}`;
  } catch {
    // not JSON
  }
  return `Brevo ${status}: ${body.slice(0, 300)}`;
}

async function sendWithBrevo(apiKey: string, message: MailMessage): Promise<MailResult> {
  const sender = process.env.MAIL_FROM;
  if (!sender) {
    return failed('BREVO_API_KEY è impostata ma manca MAIL_FROM (il mittente verificato su Brevo)');
  }
  try {
    const response = await fetch('https://api.brevo.com/v3/smtp/email', {
      method: 'POST',
      headers: { 'api-key': apiKey, 'content-type': 'application/json', accept: 'application/json' },
      body: JSON.stringify({
        sender: { email: sender, ...(message.fromName ? { name: message.fromName } : {}) },
        to: [{ email: message.to }],
        ...(message.replyTo ? { replyTo: { email: message.replyTo } } : {}),
        subject: message.subject,
        htmlContent: message.html,
        textContent: message.text,
        // The API takes no MIME parts: the invitation travels as an .ics attachment
        ...(message.calendar
          ? {
              attachment: [
                { name: message.calendar.filename, content: Buffer.from(message.calendar.content).toString('base64') },
              ],
            }
          : {}),
      }),
      signal: AbortSignal.timeout(15_000),
    });
    if (!response.ok) return failed(brevoError(response.status, await response.text()));
    return { status: 'SENT' };
  } catch (error) {
    return failed(`Brevo: ${error instanceof Error ? error.message : String(error)}`);
  }
}

export async function sendMail(message: MailMessage): Promise<MailResult> {
  const brevoKey = process.env.BREVO_API_KEY;
  if (brevoKey) return sendWithBrevo(brevoKey, message);

  const transport = getSmtpTransporter();
  if (!transport) return { status: 'NOT_CONFIGURED' };
  const fromAddress = process.env.MAIL_FROM || process.env.SMTP_USER!;
  try {
    await transport.sendMail({
      from: message.fromName ? { name: message.fromName, address: fromAddress } : fromAddress,
      to: message.to,
      replyTo: message.replyTo,
      subject: message.subject,
      text: message.text,
      html: message.html,
      ...(message.calendar
        ? {
            // text/calendar;method=... alternative part plus the same file attached
            icalEvent: {
              method: message.calendar.method,
              filename: message.calendar.filename,
              content: message.calendar.content,
            },
          }
        : {}),
    });
    return { status: 'SENT' };
  } catch (error) {
    return failed(`SMTP: ${error instanceof Error ? error.message : String(error)}`);
  }
}

/** Whether a transport is set up, without sending anything */
export function isMailConfigured(): boolean {
  if (process.env.BREVO_API_KEY) return Boolean(process.env.MAIL_FROM);
  return getSmtpTransporter() !== null;
}

/** Test hook: forget the cached transport so env changes are picked up */
export function resetMailerForTests(): void {
  transporter = undefined;
}
