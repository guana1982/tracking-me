export const escapeHtml = (value: string) =>
  value.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);

export function tricountGroupLink(frontendUrl: string, groupId: string): string {
  return `${frontendUrl.replace(/\/+$/, '')}/tricount/${encodeURIComponent(groupId)}`;
}

export interface InviteEmailInput {
  inviterName: string;
  inviteeName: string;
  inviteeEmail: string;
  groupName: string;
  link: string;
}

/** Italian invitation email: who invited you, to which group, and which Google account to use */
export function buildInviteEmail(input: InviteEmailInput): { subject: string; text: string; html: string } {
  const subject = `${input.inviterName} ti ha invitato al Tricount "${input.groupName}"`;
  const text = [
    `Ciao ${input.inviteeName},`,
    '',
    `${input.inviterName} ti ha aggiunto al gruppo "${input.groupName}" per dividere le spese.`,
    '',
    `Apri il gruppo: ${input.link}`,
    '',
    `Entra con "Accedi con Google" usando questo account: ${input.inviteeEmail}.`,
    'Potrai vedere le spese, aggiungerne di nuove e controllare i saldi.',
  ].join('\n');

  const e = {
    inviter: escapeHtml(input.inviterName),
    invitee: escapeHtml(input.inviteeName),
    email: escapeHtml(input.inviteeEmail),
    group: escapeHtml(input.groupName),
    link: escapeHtml(input.link),
  };
  const html = `<!doctype html>
<html lang="it"><body style="margin:0;padding:24px;background:#f8fafc;font-family:-apple-system,Segoe UI,Roboto,Helvetica,Arial,sans-serif;color:#0f172a">
  <div style="max-width:480px;margin:0 auto;background:#ffffff;border:1px solid #e2e8f0;border-radius:16px;padding:28px">
    <p style="margin:0 0 12px;font-size:16px">Ciao ${e.invitee},</p>
    <p style="margin:0 0 20px;font-size:16px;line-height:1.5"><strong>${e.inviter}</strong> ti ha aggiunto al gruppo <strong>${e.group}</strong> per dividere le spese.</p>
    <p style="margin:0 0 24px"><a href="${e.link}" style="display:inline-block;background:#0f172a;color:#ffffff;text-decoration:none;padding:12px 20px;border-radius:12px;font-weight:600">Apri il gruppo</a></p>
    <p style="margin:0 0 8px;font-size:14px;color:#475569;line-height:1.5">Entra con <em>Accedi con Google</em> usando questo account: <strong>${e.email}</strong>.</p>
    <p style="margin:0;font-size:13px;color:#94a3b8;line-height:1.5">Se il pulsante non funziona, copia questo link: <br><a href="${e.link}" style="color:#0284c7">${e.link}</a></p>
  </div>
</body></html>`;
  return { subject, text, html };
}
