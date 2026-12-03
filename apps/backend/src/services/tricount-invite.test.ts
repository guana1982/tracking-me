import { describe, expect, it } from 'vitest';
import { buildInviteEmail, tricountGroupLink } from './tricount-invite.js';

describe('tricount invite email', () => {
  it('links straight to the group', () => {
    expect(tricountGroupLink('https://app.example.com/', 'abc')).toBe('https://app.example.com/tricount/abc');
  });

  it('names the inviter, the group and the Google account to use, escaping HTML', () => {
    const mail = buildInviteEmail({
      inviterName: 'Daniele',
      inviteeName: 'Fra',
      inviteeEmail: 'fra@gmail.com',
      groupName: 'Casa <3',
      link: 'https://app.example.com/tricount/abc',
    });
    expect(mail.subject).toBe('Daniele ti ha invitato al Tricount "Casa <3"');
    expect(mail.text).toContain('https://app.example.com/tricount/abc');
    expect(mail.text).toContain('fra@gmail.com');
    expect(mail.html).toContain('Casa &lt;3');
    expect(mail.html).not.toContain('Casa <3');
  });
});
