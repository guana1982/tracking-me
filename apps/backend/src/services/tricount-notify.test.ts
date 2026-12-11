import { describe, expect, it } from 'vitest';
import { buildEntryEmail, notificationRecipients } from './tricount-notify.js';

const member = (id: string, extra: Partial<{ email: string | null; userId: string | null; emailNotifications: boolean }>) => ({
  id,
  displayName: id,
  email: `${id}@gmail.com`,
  userId: `user-${id}`,
  emailNotifications: true,
  ...extra,
});

describe('tricount entry notifications', () => {
  it('skips the author, name-only participants and whoever turned the emails off', () => {
    const members = [
      member('daniele', {}),
      member('fra', {}),
      member('ospite', { email: null, userId: null }),
      member('luca', { emailNotifications: false }),
      member('invitato', { userId: null }),
    ];
    expect(notificationRecipients(members, 'user-daniele').map((m) => m.id)).toEqual(['fra', 'invitato']);
  });

  it('says who added what and the reader’s share, escaping HTML', () => {
    const mail = buildEntryEmail({
      kind: 'EXPENSE',
      authorName: 'Fra',
      recipientName: 'Daniele',
      groupName: 'Casa <3',
      label: 'Cena',
      amount: 45,
      payerName: 'Fra',
      myShare: 22.5,
      link: 'https://app.example.com/tricount/abc',
    });
    expect(mail.subject).toMatch(/^Fra ha aggiunto Cena 45,00\s€ · Casa <3$/);
    expect(mail.text).toMatch(/La tua quota: 22,50\s€/);
    expect(mail.text).toContain('https://app.example.com/tricount/abc');
    expect(mail.html).toContain('Casa &lt;3');
    expect(mail.html).not.toContain('Casa <3');
  });

  it('describes a reimbursement from one person to another', () => {
    const mail = buildEntryEmail({
      kind: 'TRANSFER',
      authorName: 'Fra',
      recipientName: 'Daniele',
      groupName: 'Casa',
      label: 'Rimborso',
      amount: 20,
      payerName: 'Fra',
      transferToName: 'Daniele',
      link: 'https://app.example.com/tricount/abc',
    });
    expect(mail.subject).toMatch(/^Fra ha registrato un rimborso di 20,00\s€ da Fra a Daniele/);
    expect(mail.text).not.toContain('quota');
  });
});
