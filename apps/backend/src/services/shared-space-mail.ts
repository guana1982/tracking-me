import { escapeHtml } from './tricount-invite.js';

export function sharedSpaceLink(frontendUrl: string, spaceId: string): string {
  return `${frontendUrl.replace(/\/+$/, '')}/condivisi/${encodeURIComponent(spaceId)}`;
}

export interface SpaceInviteEmailInput {
  inviterName: string;
  inviteeName: string;
  inviteeEmail: string;
  spaceName: string;
  link: string;
}

/** Italian invitation email: who invited you, to which space, and which Google account to use */
export function buildSpaceInviteEmail(input: SpaceInviteEmailInput): { subject: string; text: string; html: string } {
  const subject = `${input.inviterName} ti ha invitato a "${input.spaceName}" su Condivisi`;
  const text = [
    `Ciao ${input.inviteeName},`,
    '',
    `${input.inviterName} ti ha aggiunto allo spazio condiviso "${input.spaceName}".`,
    '',
    `Apri lo spazio: ${input.link}`,
    '',
    `Entra con "Accedi con Google" usando questo account: ${input.inviteeEmail}.`,
    'Vedrai cartelle, note e liste di tutti e potrai aggiungerne o modificarle.',
  ].join('\n');
  const e = {
    inviter: escapeHtml(input.inviterName),
    invitee: escapeHtml(input.inviteeName),
    email: escapeHtml(input.inviteeEmail),
    space: escapeHtml(input.spaceName),
    link: escapeHtml(input.link),
  };
  const html = `<!doctype html>
<html lang="it"><body style="margin:0;padding:24px;background:#f8fafc;font-family:-apple-system,Segoe UI,Roboto,Helvetica,Arial,sans-serif;color:#0f172a">
  <div style="max-width:480px;margin:0 auto;background:#ffffff;border:1px solid #e2e8f0;border-radius:16px;padding:28px">
    <p style="margin:0 0 12px;font-size:16px">Ciao ${e.invitee},</p>
    <p style="margin:0 0 4px;font-size:16px;line-height:1.5"><strong>${e.inviter}</strong> ti ha aggiunto allo spazio condiviso <strong>${e.space}</strong>: cartelle, note e liste in comune.</p>
    <p style="margin:20px 0 24px"><a href="${e.link}" style="display:inline-block;background:#0f172a;color:#ffffff;text-decoration:none;padding:12px 20px;border-radius:12px;font-weight:600">Apri lo spazio</a></p>
    <p style="margin:0 0 8px;font-size:14px;color:#475569;line-height:1.5">Entra con <em>Accedi con Google</em> usando questo account: <strong>${e.email}</strong>.</p>
    <p style="margin:0;font-size:13px;color:#94a3b8;line-height:1.5">Se il pulsante non funziona, copia questo link: <br><a href="${e.link}" style="color:#0284c7">${e.link}</a></p>
  </div>
</body></html>`;
  return { subject, text, html };
}
