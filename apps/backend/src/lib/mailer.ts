import nodemailer, { type Transporter } from 'nodemailer';

/**
 * Outgoing email over SMTP (e.g. Gmail with an app password).
 * Configured by SMTP_HOST, SMTP_PORT, SMTP_USER, SMTP_PASS and optional MAIL_FROM.
 * Without them every send reports NOT_CONFIGURED and the caller falls back to a link.
 */
let transporter: Transporter | null | undefined;

function getTransporter(): Transporter | null {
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
    auth: { user: SMTP_USER, pass: SMTP_PASS },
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
}

export type MailResult = 'SENT' | 'NOT_CONFIGURED' | 'FAILED';

export async function sendMail(message: MailMessage): Promise<MailResult> {
  const transport = getTransporter();
  if (!transport) return 'NOT_CONFIGURED';
  const fromAddress = process.env.MAIL_FROM || process.env.SMTP_USER!;
  try {
    await transport.sendMail({
      from: message.fromName ? { name: message.fromName, address: fromAddress } : fromAddress,
      to: message.to,
      replyTo: message.replyTo,
      subject: message.subject,
      text: message.text,
      html: message.html,
    });
    return 'SENT';
  } catch (error) {
    console.error('Email send failed:', error instanceof Error ? error.message : error);
    return 'FAILED';
  }
}

/** Test hook: forget the cached transport so env changes are picked up */
export function resetMailerForTests(): void {
  transporter = undefined;
}
