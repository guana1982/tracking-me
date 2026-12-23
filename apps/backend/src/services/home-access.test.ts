import { beforeEach, describe, expect, it, vi } from 'vitest';

const contact = (over: Record<string, unknown>) => ({
  id: 'c1',
  monitorId: 'm1',
  name: 'Fra',
  email: 'fra@gmail.com',
  phone: null,
  notifyPower: true,
  notifyInternet: false,
  pageAccess: true,
  canControlAc: false,
  invitedAt: null,
  createdAt: new Date(),
  ...over,
});

let monitor: { id: string; userId: string; contacts: ReturnType<typeof contact>[] } | null;

vi.mock('../lib/prisma.js', () => ({
  prisma: {
    homeMonitor: {
      findUnique: vi.fn(async ({ where }: { where: { id?: string; userId?: string } }) => {
        if (!monitor) return null;
        if (where.id && where.id !== monitor.id) return null;
        if (where.userId && where.userId !== monitor.userId) return null;
        return monitor;
      }),
    },
  },
}));

const { homeMonitorService } = await import('./home-monitor.service.js');
const { buildHomeInviteEmail } = await import('./home-monitor-mail.js');

const daniele = { id: 'u-owner', email: 'daniele@gmail.com', name: 'Daniele' };
const fra = { id: 'u-fra', email: 'Fra@Gmail.com', name: 'Fra' };

describe('who can open a house', () => {
  beforeEach(() => {
    monitor = { id: 'm1', userId: daniele.id, contacts: [contact({})] };
  });

  it('lets the owner in, with or without the id', async () => {
    expect(await homeMonitorService.resolveAccess(daniele, 'm1')).toMatchObject({ ownerUserId: daniele.id, guest: null });
    expect(await homeMonitorService.resolveAccess(daniele)).toMatchObject({ monitorId: 'm1', guest: null });
  });

  it('lets in a contact with page access, matching the Google email in any case', async () => {
    const access = await homeMonitorService.resolveAccess(fra, 'm1');
    expect(access.ownerUserId).toBe(daniele.id);
    expect(access.guest?.id).toBe('c1');
  });

  it('keeps out a contact without page access and anyone else, as not found', async () => {
    monitor!.contacts = [contact({ pageAccess: false })];
    await expect(homeMonitorService.resolveAccess(fra, 'm1')).rejects.toMatchObject({ statusCode: 404 });
    monitor!.contacts = [contact({})];
    await expect(
      homeMonitorService.resolveAccess({ id: 'u-x', email: 'other@gmail.com', name: null }, 'm1')
    ).rejects.toMatchObject({ statusCode: 404 });
    await expect(homeMonitorService.resolveAccess(fra, 'nope')).rejects.toMatchObject({ statusCode: 404 });
  });

  it('without an id, a guest gets their own house, never the shared one', async () => {
    expect(await homeMonitorService.resolveAccess(fra)).toMatchObject({ monitorId: null, ownerUserId: fra.id });
  });
});

describe('invite email', () => {
  it('names the account to sign in with and what the guest may do', () => {
    const base = {
      inviterName: 'Daniele',
      inviteeName: 'Fra <3',
      inviteeEmail: 'fra@gmail.com',
      homeName: 'Casa',
      link: 'https://app.example.com/casa/m1',
    };
    const viewOnly = buildHomeInviteEmail({ ...base, canControlAc: false });
    expect(viewOnly.subject).toBe('Daniele ti ha dato accesso a "Casa"');
    expect(viewOnly.text).toContain('fra@gmail.com');
    expect(viewOnly.text).toContain('https://app.example.com/casa/m1');
    expect(viewOnly.text).not.toContain('accendere');
    expect(viewOnly.html).toContain('Fra &lt;3');
    expect(buildHomeInviteEmail({ ...base, canControlAc: true }).text).toContain('accendere e spegnere');
  });
});
