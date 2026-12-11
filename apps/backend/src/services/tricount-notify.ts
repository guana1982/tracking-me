import type { TricountNotificationDTO } from '@budget/shared';
import { escapeHtml } from './tricount-invite.js';

const euro = new Intl.NumberFormat('it-IT', { style: 'currency', currency: 'EUR' });
export const formatEuro = (amount: number) => euro.format(amount);

interface NotifiableMember {
  id: string;
  displayName: string;
  email: string | null;
  userId: string | null;
  emailNotifications: boolean;
}

/** Everyone with an email who did not write the entry and has not turned the emails off */
export function notificationRecipients<T extends NotifiableMember>(members: T[], authorUserId: string): T[] {
  return members.filter((m) => m.email && m.emailNotifications && m.userId !== authorUserId);
}

export interface EntryEmailInput {
  kind: 'EXPENSE' | 'TRANSFER';
  authorName: string;
  recipientName: string;
  groupName: string;
  label: string;
  amount: number;
  payerName: string;
  /** TRANSFER: who received the money */
  transferToName?: string;
  /** EXPENSE: the recipient's own part, if they take part */
  myShare?: number | null;
  link: string;
}

/** Italian notice of a new expense or reimbursement, e.g. "Fra ha aggiunto Cena 45,00 €" */
export function buildEntryEmail(input: EntryEmailInput): { subject: string; text: string; html: string } {
  const amount = formatEuro(input.amount);
  const isTransfer = input.kind === 'TRANSFER';
  const headline = isTransfer
    ? `${input.authorName} ha registrato un rimborso di ${amount} da ${input.payerName} a ${input.transferToName}`
    : `${input.authorName} ha aggiunto ${input.label} ${amount}`;
  const subject = `${headline} · ${input.groupName}`;
  const details: string[] = isTransfer
    ? []
    : [
        `Pagato da ${input.payerName}.`,
        input.myShare ? `La tua quota: ${formatEuro(input.myShare)}.` : 'Non partecipi a questa spesa.',
      ];
  const optOut = 'Non vuoi più queste email? Disattivale nella scheda Persone del gruppo.';

  const text = [
    `Ciao ${input.recipientName},`,
    '',
    `${headline} nel gruppo "${input.groupName}".`,
    ...(details.length ? ['', ...details] : []),
    '',
    `Apri il gruppo: ${input.link}`,
    '',
    optOut,
  ].join('\n');

  const e = {
    recipient: escapeHtml(input.recipientName),
    headline: escapeHtml(headline),
    group: escapeHtml(input.groupName),
    link: escapeHtml(input.link),
  };
  const detailsHtml = details
    .map((d) => `<p style="margin:0 0 6px;font-size:15px;color:#334155">${escapeHtml(d)}</p>`)
    .join('');
  const html = `<!doctype html>
<html lang="it"><body style="margin:0;padding:24px;background:#f8fafc;font-family:-apple-system,Segoe UI,Roboto,Helvetica,Arial,sans-serif;color:#0f172a">
  <div style="max-width:480px;margin:0 auto;background:#ffffff;border:1px solid #e2e8f0;border-radius:16px;padding:28px">
    <p style="margin:0 0 12px;font-size:16px">Ciao ${e.recipient},</p>
    <p style="margin:0 0 16px;font-size:16px;line-height:1.5"><strong>${e.headline}</strong> nel gruppo <strong>${e.group}</strong>.</p>
    ${detailsHtml}
    <p style="margin:20px 0 24px"><a href="${e.link}" style="display:inline-block;background:#0f172a;color:#ffffff;text-decoration:none;padding:12px 20px;border-radius:12px;font-weight:600">Apri il gruppo</a></p>
    <p style="margin:0;font-size:13px;color:#94a3b8;line-height:1.5">${escapeHtml(optOut)}</p>
  </div>
</body></html>`;
  return { subject, text, html };
}

interface FeedMember {
  id: string;
  displayName: string;
  userId: string | null;
}

export interface FeedEntry {
  id: string;
  kind: string;
  label: string;
  amount: number;
  paidByMemberId: string;
  createdByUserId: string | null;
  createdAt: Date;
  shares: { memberId: string }[];
}

/** An entry as the bell shows it: unread when added after the viewer last opened the group */
export function toNotification(
  entry: FeedEntry,
  group: { id: string; name: string; members: FeedMember[] },
  lastSeenAt: Date
): TricountNotificationDTO {
  const nameOf = (memberId: string | undefined) =>
    group.members.find((m) => m.id === memberId)?.displayName ?? 'Qualcuno';
  const kind = entry.kind === 'TRANSFER' ? 'TRANSFER' : 'EXPENSE';
  return {
    entryId: entry.id,
    groupId: group.id,
    groupName: group.name,
    kind,
    label: entry.label,
    amount: entry.amount,
    authorName: group.members.find((m) => m.userId && m.userId === entry.createdByUserId)?.displayName ?? 'Qualcuno',
    payerName: nameOf(entry.paidByMemberId),
    transferToName: kind === 'TRANSFER' ? nameOf(entry.shares[0]?.memberId) : null,
    createdAt: entry.createdAt.toISOString(),
    unread: entry.createdAt > lastSeenAt,
  };
}
