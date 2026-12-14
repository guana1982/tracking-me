import type {
  Category,
  CreateTricountGroupDTO,
  CreateTricountMemberDTO,
  TricountEntryDTO,
  TricountEntryInputDTO,
  TricountEntryKind,
  TricountGroupCreatedDTO,
  TricountGroupDTO,
  TricountGroupSummaryDTO,
  TricountInviteResultDTO,
  TricountMemberCreatedDTO,
  TricountMemberDTO,
  TricountNotificationsDTO,
  TricountReceiptMimeType,
  TricountShareDTO,
  TricountSplitMode,
  UpdateTricountMemberDTO,
} from '@budget/shared';
import { DEFAULT_BUDGET_RULE } from '@budget/shared';
import { Prisma } from '@prisma/client';
import { prisma } from '../lib/prisma.js';
import { AppError } from '../lib/error-handler.js';
import type { AuthUser } from '../auth/auth.middleware.js';
import { sendMail } from '../lib/mailer.js';
import { buildInviteEmail, tricountGroupLink } from './tricount-invite.js';
import { buildEntryEmail, notificationRecipients, toNotification } from './tricount-notify.js';
import { monthPeriodService } from './month-period.service.js';
import { spendingCategoryService } from './spending-category.service.js';
import {
  computeBalances,
  dashboardCopyFor,
  fromCents,
  normalizeCustomShares,
  percentagesAddUp,
  splitByWeights,
  periodKeyForDate,
  splitEqually,
  suggestSettlements,
  toCents,
} from './tricount-math.js';

type MemberRow = Prisma.TricountMemberGetPayload<object>;
/** Receipt metadata only: the photo bytes are fetched one at a time when opened */
const receiptMetaSelect = { mimeType: true, sizeBytes: true, updatedAt: true, uploadedByUserId: true } as const;
type EntryRow = Prisma.TricountEntryGetPayload<{
  include: { shares: true; receipt: { select: typeof receiptMetaSelect } };
}>;

const NOTIFICATION_WINDOW_DAYS = 30;
const NOTIFICATION_LIMIT = 30;

const normalizeEmail = (email: string | null | undefined) => (email ? email.trim().toLowerCase() : null);
const dateKey = (date: Date) => date.toISOString().slice(0, 10);

/**
 * Shared expense groups. Access is by membership, not by userId ownership:
 * a member row carries the invited Google email and is linked to the account
 * the first time someone logs in with it.
 */
export class TricountService {
  // ---------------------------------------------------------------------------
  // Access
  // ---------------------------------------------------------------------------

  /** Link every pending invitation addressed to this account's email */
  private async claimInvitations(user: AuthUser): Promise<void> {
    const email = normalizeEmail(user.email);
    if (!email) return;
    const pending = await prisma.tricountMember.findMany({ where: { email, userId: null } });
    for (const member of pending) {
      const alreadyIn = await prisma.tricountMember.findFirst({
        where: { groupId: member.groupId, userId: user.id },
      });
      if (alreadyIn) continue;
      await prisma.tricountMember.update({ where: { id: member.id }, data: { userId: user.id } });
    }
  }

  /** The viewer's member row in a group, or 404 so other groups stay invisible */
  private async requireMembership(groupId: string, user: AuthUser): Promise<MemberRow> {
    await this.claimInvitations(user);
    const member = await prisma.tricountMember.findFirst({ where: { groupId, userId: user.id } });
    if (!member) throw new AppError('Gruppo non trovato', 404, 'NOT_FOUND');
    return member;
  }

  // ---------------------------------------------------------------------------
  // Groups
  // ---------------------------------------------------------------------------

  async listGroups(user: AuthUser): Promise<TricountGroupSummaryDTO[]> {
    await this.claimInvitations(user);
    const groups = await prisma.tricountGroup.findMany({
      where: { members: { some: { userId: user.id } } },
      include: { members: true, entries: { include: { shares: true } } },
      orderBy: { updatedAt: 'desc' },
    });

    return groups.map((group) => {
      const me = group.members.find((m) => m.userId === user.id)!;
      const balances = computeBalances(
        group.members.map((m) => m.id),
        group.entries.map((e) => ({ amount: e.amount, paidByMemberId: e.paidByMemberId, shares: e.shares }))
      );
      return {
        id: group.id,
        name: group.name,
        note: group.note,
        memberCount: group.members.length,
        totalSpent: this.totalSpent(group.entries),
        myBalance: balances.find((b) => b.memberId === me.id)?.balance ?? 0,
        updatedAt: group.updatedAt.toISOString(),
      };
    });
  }

  async getGroup(groupId: string, user: AuthUser): Promise<TricountGroupDTO> {
    const me = await this.requireMembership(groupId, user);
    // Opening a group (and the page's polling while it stays open) clears its news on the bell
    await prisma.tricountMember.update({ where: { id: me.id }, data: { lastSeenAt: new Date() } });
    const group = await prisma.tricountGroup.findUniqueOrThrow({
      where: { id: groupId },
      include: {
        members: { orderBy: { createdAt: 'asc' } },
        entries: {
          include: { shares: true, receipt: { select: receiptMetaSelect } },
          orderBy: [{ date: 'desc' }, { createdAt: 'desc' }],
        },
      },
    });

    const creatorIds = [
      ...new Set(group.entries.flatMap((e) => [e.createdByUserId, e.receipt?.uploadedByUserId]).filter(Boolean)),
    ] as string[];
    const creators = creatorIds.length
      ? await prisma.tricountMember.findMany({ where: { groupId, userId: { in: creatorIds } } })
      : [];
    const creatorName = new Map(creators.map((c) => [c.userId!, c.displayName]));

    const balances = computeBalances(
      group.members.map((m) => m.id),
      group.entries.map((e) => ({ amount: e.amount, paidByMemberId: e.paidByMemberId, shares: e.shares }))
    );

    return {
      id: group.id,
      name: group.name,
      note: group.note,
      noteUpdatedAt: group.noteUpdatedAt?.toISOString() ?? null,
      noteUpdatedByName:
        group.members.find((m) => m.userId && m.userId === group.noteUpdatedByUserId)?.displayName ?? null,
      members: group.members.map((m) => this.toMemberDTO(m, group.ownerUserId, user.id)),
      entries: group.entries.map((e) => this.toEntryDTO(e, creatorName)),
      balances,
      settlements: suggestSettlements(balances),
      totalSpent: this.totalSpent(group.entries),
      myMemberId: me.id,
    };
  }

  async createGroup(user: AuthUser, data: CreateTricountGroupDTO): Promise<TricountGroupCreatedDTO> {
    const myEmail = normalizeEmail(user.email);
    const others = (data.members ?? []).filter((m) => normalizeEmail(m.email) !== myEmail);
    const group = await prisma.tricountGroup.create({
      data: {
        name: data.name,
        ownerUserId: user.id,
        members: {
          create: [
            // The creator's share goes to their Dashboard unless they turn it off
            { displayName: data.myName, email: myEmail, userId: user.id, syncToDashboard: true },
            ...others.map((m) => ({ displayName: m.displayName, email: normalizeEmail(m.email) })),
          ],
        },
      },
      include: { members: true },
    });
    const invites: TricountInviteResultDTO[] = [];
    for (const member of group.members) {
      if (member.email && member.userId !== user.id) {
        invites.push(await this.sendInvite(group.id, member.id, user));
      }
    }
    return { id: group.id, invites };
  }

  async renameGroup(groupId: string, user: AuthUser, name: string): Promise<void> {
    await this.requireMembership(groupId, user);
    await prisma.tricountGroup.update({ where: { id: groupId }, data: { name } });
  }

  /** Any member can write the note; empty text removes it. */
  async updateGroupNote(groupId: string, user: AuthUser, note: string | null): Promise<void> {
    await this.requireMembership(groupId, user);
    await prisma.tricountGroup.update({
      where: { id: groupId },
      data: note
        ? { note, noteUpdatedAt: new Date(), noteUpdatedByUserId: user.id }
        : { note: null, noteUpdatedAt: null, noteUpdatedByUserId: null },
    });
  }

  /** Owner only. Dashboard copies go with the entries (FK cascade). */
  async deleteGroup(groupId: string, user: AuthUser): Promise<void> {
    await this.requireMembership(groupId, user);
    const group = await prisma.tricountGroup.findUniqueOrThrow({ where: { id: groupId } });
    if (group.ownerUserId !== user.id) {
      throw new AppError('Solo chi ha creato il gruppo può eliminarlo', 403, 'FORBIDDEN');
    }
    await prisma.$transaction([
      prisma.tricountShare.deleteMany({ where: { entry: { groupId } } }),
      prisma.tricountEntry.deleteMany({ where: { groupId } }),
      prisma.tricountGroup.delete({ where: { id: groupId } }),
    ]);
  }

  // ---------------------------------------------------------------------------
  // In-app bell
  // ---------------------------------------------------------------------------

  /** Entries others added in the viewer's groups over the last month, newest first */
  async listNotifications(user: AuthUser): Promise<TricountNotificationsDTO> {
    await this.claimInvitations(user);
    const memberships = await prisma.tricountMember.findMany({
      where: { userId: user.id },
      include: { group: { include: { members: true } } },
    });
    if (memberships.length === 0) return { unreadCount: 0, items: [] };

    const byOthers = { createdByUserId: { not: user.id } };
    const since = new Date(Date.now() - NOTIFICATION_WINDOW_DAYS * 24 * 60 * 60 * 1000);
    const [entries, unreadCount] = await Promise.all([
      prisma.tricountEntry.findMany({
        where: { groupId: { in: memberships.map((m) => m.groupId) }, createdAt: { gte: since }, ...byOthers },
        include: { shares: { select: { memberId: true } } },
        orderBy: { createdAt: 'desc' },
        take: NOTIFICATION_LIMIT,
      }),
      prisma.tricountEntry.count({
        where: {
          ...byOthers,
          OR: memberships.map((m) => ({ groupId: m.groupId, createdAt: { gt: m.lastSeenAt } })),
        },
      }),
    ]);

    const membershipByGroup = new Map(memberships.map((m) => [m.groupId, m]));
    return {
      unreadCount,
      items: entries.map((entry) => {
        const membership = membershipByGroup.get(entry.groupId)!;
        return toNotification(entry, membership.group, membership.lastSeenAt);
      }),
    };
  }

  /** Clear the bell for one group, or for all of them */
  async markNotificationsSeen(user: AuthUser, groupId?: string): Promise<void> {
    await prisma.tricountMember.updateMany({
      where: { userId: user.id, ...(groupId ? { groupId } : {}) },
      data: { lastSeenAt: new Date() },
    });
  }

  // ---------------------------------------------------------------------------
  // Members
  // ---------------------------------------------------------------------------

  async addMember(groupId: string, user: AuthUser, data: CreateTricountMemberDTO): Promise<TricountMemberCreatedDTO> {
    await this.requireMembership(groupId, user);
    const email = normalizeEmail(data.email);
    await this.assertEmailFree(groupId, email);
    const member = await prisma.tricountMember.create({
      data: { groupId, displayName: data.displayName, email },
    });
    await this.touch(groupId);
    const invite = email ? await this.sendInvite(groupId, member.id, user) : null;
    return { id: member.id, invite };
  }

  /** (Re)send the invitation email to a participant who has an email */
  async inviteMember(groupId: string, memberId: string, user: AuthUser): Promise<TricountInviteResultDTO> {
    await this.requireMembership(groupId, user);
    const member = await this.requireMember(groupId, memberId);
    if (!member.email) {
      throw new AppError('Aggiungi prima la sua email Google', 400, 'NO_EMAIL');
    }
    return this.sendInvite(groupId, memberId, user);
  }

  private async sendInvite(groupId: string, memberId: string, user: AuthUser): Promise<TricountInviteResultDTO> {
    const group = await prisma.tricountGroup.findUniqueOrThrow({ where: { id: groupId }, include: { members: true } });
    const member = group.members.find((m) => m.id === memberId)!;
    const inviter = group.members.find((m) => m.userId === user.id);
    const inviterName = inviter?.displayName || user.name || user.email;
    const link = tricountGroupLink(process.env.FRONTEND_URL || 'http://localhost:5173', groupId);
    const mail = buildInviteEmail({
      inviterName,
      inviteeName: member.displayName,
      inviteeEmail: member.email!,
      groupName: group.name,
      link,
    });
    const result = await sendMail({ to: member.email!, replyTo: user.email, fromName: inviterName, ...mail });
    return { status: result.status, email: member.email!, link, ...(result.error ? { error: result.error } : {}) };
  }

  async updateMember(
    groupId: string,
    memberId: string,
    user: AuthUser,
    data: UpdateTricountMemberDTO
  ): Promise<{ invite: TricountInviteResultDTO | null }> {
    await this.requireMembership(groupId, user);
    const member = await this.requireMember(groupId, memberId);
    const group = await prisma.tricountGroup.findUniqueOrThrow({ where: { id: groupId } });
    let emailChangedTo: string | null = null;

    if (data.syncToDashboard !== undefined && member.userId !== user.id) {
      throw new AppError('Puoi cambiare solo la tua sincronizzazione con la Dashboard', 403, 'FORBIDDEN');
    }
    if (data.emailNotifications !== undefined && member.userId !== user.id) {
      throw new AppError('Puoi cambiare solo le tue notifiche email', 403, 'FORBIDDEN');
    }

    const update: Prisma.TricountMemberUpdateInput = {};
    if (data.displayName !== undefined) update.displayName = data.displayName;
    if (data.syncToDashboard !== undefined) update.syncToDashboard = data.syncToDashboard;
    if (data.emailNotifications !== undefined) update.emailNotifications = data.emailNotifications;
    if (data.email !== undefined) {
      const email = normalizeEmail(data.email);
      if (email !== member.email) {
        if (member.userId === group.ownerUserId) {
          throw new AppError("L'email di chi ha creato il gruppo non si può cambiare", 400, 'OWNER_EMAIL');
        }
        await this.assertEmailFree(groupId, email, member.id);
        update.email = email;
        // A different address is a different person: the old account loses access
        update.user = { disconnect: true };
        update.syncToDashboard = false;
        emailChangedTo = email;
      }
    }

    await prisma.tricountMember.update({ where: { id: memberId }, data: update });

    // Name, account or sync changes all reshape that member's Dashboard copies
    await this.resyncGroup(groupId);
    await this.touch(groupId);
    return { invite: emailChangedTo ? await this.sendInvite(groupId, memberId, user) : null };
  }

  async removeMember(groupId: string, memberId: string, user: AuthUser): Promise<void> {
    await this.requireMembership(groupId, user);
    const member = await this.requireMember(groupId, memberId);
    const group = await prisma.tricountGroup.findUniqueOrThrow({ where: { id: groupId } });
    if (member.userId === group.ownerUserId) {
      throw new AppError('Chi ha creato il gruppo non può essere rimosso', 400, 'OWNER_MEMBER');
    }
    const used = await prisma.tricountEntry.count({
      where: { groupId, OR: [{ paidByMemberId: memberId }, { shares: { some: { memberId } } }] },
    });
    if (used > 0) {
      throw new AppError(
        'Questa persona compare già in alcune spese: modificale o eliminale prima di rimuoverla',
        409,
        'MEMBER_IN_USE'
      );
    }
    await prisma.tricountMember.delete({ where: { id: memberId } });
    await this.touch(groupId);
  }

  // ---------------------------------------------------------------------------
  // Entries
  // ---------------------------------------------------------------------------

  async createEntry(groupId: string, user: AuthUser, data: TricountEntryInputDTO): Promise<{ id: string }> {
    await this.requireMembership(groupId, user);
    const prepared = await this.prepareEntry(groupId, data);
    const entry = await prisma.tricountEntry.create({
      data: {
        groupId,
        kind: prepared.kind,
        label: data.label,
        amount: prepared.amount,
        date: new Date(`${data.date}T00:00:00.000Z`),
        paidByMemberId: data.paidByMemberId,
        splitMode: prepared.splitMode,
        category: prepared.category,
        notes: data.notes || null,
        createdByUserId: user.id,
        shares: { create: prepared.shares },
      },
    });
    await this.syncEntry(entry.id);
    await this.touch(groupId);
    // Emails go out in the background: a slow or failing provider never blocks saving
    void this.notifyNewEntry(entry.id, user).catch((error) =>
      console.error(`Tricount notification failed: ${error instanceof Error ? error.message : String(error)}`)
    );
    return { id: entry.id };
  }

  /** Tell the other members by email that an expense or a reimbursement was added */
  private async notifyNewEntry(entryId: string, user: AuthUser): Promise<void> {
    const entry = await prisma.tricountEntry.findUnique({
      where: { id: entryId },
      include: { shares: true, group: { include: { members: true } } },
    });
    if (!entry) return;
    const members = entry.group.members;
    const recipients = notificationRecipients(members, user.id);
    if (recipients.length === 0) return;

    const nameOf = (memberId: string) => members.find((m) => m.id === memberId)?.displayName ?? 'Qualcuno';
    const author = members.find((m) => m.userId === user.id);
    const authorName = author?.displayName || user.name || user.email;
    const link = tricountGroupLink(process.env.FRONTEND_URL || 'http://localhost:5173', entry.groupId);
    const kind = entry.kind === 'TRANSFER' ? 'TRANSFER' : 'EXPENSE';

    for (const recipient of recipients) {
      const mail = buildEntryEmail({
        kind,
        authorName,
        recipientName: recipient.displayName,
        groupName: entry.group.name,
        label: entry.label,
        amount: entry.amount,
        payerName: nameOf(entry.paidByMemberId),
        transferToName: kind === 'TRANSFER' && entry.shares[0] ? nameOf(entry.shares[0].memberId) : undefined,
        myShare: entry.shares.find((s) => s.memberId === recipient.id)?.amount ?? null,
        link,
      });
      await sendMail({ to: recipient.email!, replyTo: user.email, fromName: authorName, ...mail });
    }
  }

  async updateEntry(
    groupId: string,
    entryId: string,
    user: AuthUser,
    data: TricountEntryInputDTO
  ): Promise<void> {
    await this.requireMembership(groupId, user);
    await this.requireEntry(groupId, entryId);
    const prepared = await this.prepareEntry(groupId, data);
    await prisma.$transaction([
      prisma.tricountShare.deleteMany({ where: { entryId } }),
      prisma.tricountEntry.update({
        where: { id: entryId },
        data: {
          kind: prepared.kind,
          label: data.label,
          amount: prepared.amount,
          date: new Date(`${data.date}T00:00:00.000Z`),
          paidByMemberId: data.paidByMemberId,
          splitMode: prepared.splitMode,
          category: prepared.category,
          notes: data.notes || null,
          shares: { create: prepared.shares },
        },
      }),
    ]);
    await this.syncEntry(entryId);
    await this.touch(groupId);
  }

  async deleteEntry(groupId: string, entryId: string, user: AuthUser): Promise<void> {
    await this.requireMembership(groupId, user);
    await this.requireEntry(groupId, entryId);
    // Shares and Dashboard copies cascade
    await prisma.tricountEntry.delete({ where: { id: entryId } });
    await this.touch(groupId);
  }

  // ---------------------------------------------------------------------------
  // Dashboard sync
  // ---------------------------------------------------------------------------

  /**
   * Make each member's Dashboard match one shared entry: every linked account
   * with sync on gets an Expense for its own share; everyone else gets none.
   */
  async syncEntry(entryId: string): Promise<void> {
    const entry = await prisma.tricountEntry.findUnique({
      where: { id: entryId },
      include: {
        shares: true,
        group: { include: { members: true } },
        dashboardExpenses: { include: { monthPeriod: { select: { userId: true } } } },
      },
    });
    if (!entry) return;

    const payer = entry.group.members.find((m) => m.id === entry.paidByMemberId);
    const targets = new Map<string, { member: MemberRow; amount: number }>();
    if (entry.kind === 'EXPENSE') {
      for (const share of entry.shares) {
        const member = entry.group.members.find((m) => m.id === share.memberId);
        if (member?.userId && member.syncToDashboard && toCents(share.amount) > 0) {
          targets.set(member.userId, { member, amount: share.amount });
        }
      }
    }

    // Drop copies nobody should have any more
    const existingByUser = new Map<string, (typeof entry.dashboardExpenses)[number]>();
    for (const copy of entry.dashboardExpenses) {
      const owner = copy.monthPeriod.userId;
      if (!targets.has(owner) || existingByUser.has(owner)) {
        await prisma.expense.delete({ where: { id: copy.id } });
      } else {
        existingByUser.set(owner, copy);
      }
    }

    const day = dateKey(entry.date);
    for (const [userId, { member, amount }] of targets) {
      const periodKey = periodKeyForDate(day, await this.cutoffDayFor(userId, day));
      const [year, month] = periodKey.split('-').map(Number);
      const period = await monthPeriodService.getOrCreate(userId, year, month);
      const { label, tricountType } = dashboardCopyFor(
        entry.label,
        member.id === entry.paidByMemberId,
        payer?.displayName ?? 'Altro'
      );
      const [y, m, d] = day.split('-').map(Number);
      const fields = {
        monthPeriodId: period.id,
        date: new Date(y, m - 1, d, 12, 0, 0),
        category: entry.category,
        label,
        amount: amount,
        notes: entry.notes,
        tricountType,
      };

      const existing = existingByUser.get(userId);
      if (existing) {
        const reclassify = !existing.spendingCategoryManual && existing.label !== label;
        await prisma.expense.update({
          where: { id: existing.id },
          data: {
            ...fields,
            ...(reclassify
              ? {
                  spendingCategoryId:
                    entry.category === 'SAVINGS' ? null : await spendingCategoryService.classifyForUser(userId, label),
                }
              : {}),
          },
        });
      } else {
        await prisma.expense.create({
          data: {
            ...fields,
            tricountEntryId: entry.id,
            spendingCategoryId:
              entry.category === 'SAVINGS' ? null : await spendingCategoryService.classifyForUser(userId, label),
          },
        });
      }
    }
  }

  private async resyncGroup(groupId: string): Promise<void> {
    const entries = await prisma.tricountEntry.findMany({ where: { groupId }, select: { id: true } });
    for (const entry of entries) await this.syncEntry(entry.id);
  }

  /** Payday of the calendar month the day falls in, as the Dashboard reads it */
  private async cutoffDayFor(userId: string, day: string): Promise<number> {
    const period = await prisma.monthPeriod.findFirst({
      where: { userId, periodKey: day.slice(0, 7) },
      include: { budgetRule: true },
    });
    return period?.budgetRule?.cutoffDay ?? DEFAULT_BUDGET_RULE.cutoffDay;
  }

  // ---------------------------------------------------------------------------
  // Helpers
  // ---------------------------------------------------------------------------

  private async prepareEntry(
    groupId: string,
    data: TricountEntryInputDTO
  ): Promise<{
    kind: TricountEntryKind;
    amount: number;
    category: Category;
    splitMode: TricountSplitMode;
    shares: TricountShareDTO[];
  }> {
    const members = await prisma.tricountMember.findMany({ where: { groupId }, select: { id: true } });
    const memberIds = new Set(members.map((m) => m.id));
    const assertMember = (id: string) => {
      if (!memberIds.has(id)) throw new AppError('Partecipante non valido', 400, 'INVALID_MEMBER');
    };

    assertMember(data.paidByMemberId);
    const amount = fromCents(toCents(data.amount));
    let shares: TricountShareDTO[];
    let splitMode: TricountSplitMode = 'EQUAL';

    if (data.kind === 'TRANSFER') {
      const recipient = data.participantIds?.[0] ?? data.customShares?.[0]?.memberId;
      if (!recipient) throw new AppError('Scegli chi riceve il rimborso', 400, 'INVALID_MEMBER');
      assertMember(recipient);
      if (recipient === data.paidByMemberId) {
        throw new AppError('Un rimborso va da una persona a un’altra', 400, 'INVALID_TRANSFER');
      }
      shares = [{ memberId: recipient, amount }];
    } else if (data.weights && (data.splitMode === 'SHARES' || data.splitMode === 'PERCENT')) {
      data.weights.forEach((w) => assertMember(w.memberId));
      const positive = data.weights.filter((w) => w.weight > 0);
      if (data.splitMode === 'PERCENT' && !percentagesAddUp(positive)) {
        throw new AppError('Le percentuali devono sommare 100%', 400, 'INVALID_SHARES');
      }
      const split = splitByWeights(amount, positive);
      if (!split) throw new AppError('Scegli almeno un partecipante', 400, 'INVALID_SHARES');
      shares = split.filter((s) => toCents(s.amount) > 0);
      if (shares.length === 0) throw new AppError('Importo troppo piccolo da dividere', 400, 'INVALID_SHARES');
      splitMode = data.splitMode;
    } else if (data.customShares) {
      data.customShares.forEach((s) => assertMember(s.memberId));
      const normalized = normalizeCustomShares(amount, data.customShares);
      if (!normalized || normalized.length === 0) {
        throw new AppError("Le quote devono sommare esattamente l'importo", 400, 'INVALID_SHARES');
      }
      shares = normalized;
      splitMode = 'AMOUNTS';
    } else {
      const ids = data.participantIds ?? [];
      ids.forEach(assertMember);
      shares = splitEqually(amount, ids);
    }

    return { kind: data.kind, amount, category: data.category ?? 'NEEDS', splitMode, shares };
  }

  private async requireMember(groupId: string, memberId: string): Promise<MemberRow> {
    const member = await prisma.tricountMember.findFirst({ where: { id: memberId, groupId } });
    if (!member) throw new AppError('Partecipante non trovato', 404, 'NOT_FOUND');
    return member;
  }

  private async requireEntry(groupId: string, entryId: string): Promise<void> {
    const entry = await prisma.tricountEntry.findFirst({ where: { id: entryId, groupId }, select: { id: true } });
    if (!entry) throw new AppError('Spesa non trovata', 404, 'NOT_FOUND');
  }

  private async assertEmailFree(groupId: string, email: string | null, exceptMemberId?: string): Promise<void> {
    if (!email) return;
    const clash = await prisma.tricountMember.findFirst({
      where: { groupId, email, ...(exceptMemberId ? { id: { not: exceptMemberId } } : {}) },
    });
    if (clash) throw new AppError('Questa email è già nel gruppo', 409, 'DUPLICATE_ENTRY');
  }

  private async touch(groupId: string): Promise<void> {
    await prisma.tricountGroup.update({ where: { id: groupId }, data: { updatedAt: new Date() } });
  }

  private totalSpent(entries: { kind: string; amount: number }[]): number {
    return fromCents(entries.filter((e) => e.kind === 'EXPENSE').reduce((sum, e) => sum + toCents(e.amount), 0));
  }

  private toMemberDTO(member: MemberRow, ownerUserId: string, viewerId: string): TricountMemberDTO {
    return {
      id: member.id,
      displayName: member.displayName,
      email: member.email,
      isOwner: member.userId === ownerUserId,
      hasJoined: Boolean(member.userId),
      isMe: member.userId === viewerId,
      syncToDashboard: member.syncToDashboard,
      emailNotifications: member.emailNotifications,
    };
  }

  private toEntryDTO(entry: EntryRow, creatorName: Map<string, string>): TricountEntryDTO {
    return {
      id: entry.id,
      groupId: entry.groupId,
      kind: entry.kind as TricountEntryKind,
      label: entry.label,
      amount: entry.amount,
      date: dateKey(entry.date),
      paidByMemberId: entry.paidByMemberId,
      category: entry.category as Category,
      notes: entry.notes,
      splitMode: entry.splitMode as TricountSplitMode,
      shares: entry.shares.map((s) => ({ memberId: s.memberId, amount: s.amount, weight: s.weight })),
      createdByName: entry.createdByUserId ? creatorName.get(entry.createdByUserId) ?? null : null,
      createdAt: entry.createdAt.toISOString(),
      receipt: entry.receipt
        ? {
            mimeType: entry.receipt.mimeType as TricountReceiptMimeType,
            sizeBytes: entry.receipt.sizeBytes,
            uploadedAt: entry.receipt.updatedAt.toISOString(),
            uploadedByName: entry.receipt.uploadedByUserId
              ? creatorName.get(entry.receipt.uploadedByUserId) ?? null
              : null,
          }
        : null,
    };
  }
}

export const tricountService = new TricountService();
