import type {
  CreateSharedSpaceDTO,
  CreateSharedSpaceMemberDTO,
  CreateSharedSpaceNodeDTO,
  SharedSpaceCreatedDTO,
  SharedSpaceDTO,
  SharedSpaceInviteResultDTO,
  SharedSpaceItemDTO,
  SharedSpaceMemberCreatedDTO,
  SharedSpaceMemberDTO,
  SharedSpaceNodeDTO,
  SharedSpaceNodeType,
  SharedSpaceNoteSavedDTO,
  SharedSpaceNotificationDTO,
  SharedSpaceNotificationsDTO,
  SharedSpaceSummaryDTO,
  SharedSpaceTodoItemDTO,
  UpdateSharedSpaceNodeDTO,
  UpdateSharedSpaceTodoDTO,
  UploadSharedSpaceFileDTO,
} from '@budget/shared';
import {
  SHARED_SPACE_FILE_MAX_BYTES,
  SHARED_SPACE_STORAGE_MAX_BYTES,
  formatSharedSpaceBytes,
  SHARED_SPACE_MAX_DEPTH,
  SHARED_SPACE_MAX_NODES,
  SHARED_SPACE_MAX_TODO_ITEMS,
  SHARED_SPACE_NODE_TYPES,
  sharedSpaceDepth,
  sharedSpaceSubtreeHeight,
  sharedSpaceSubtreeIds,
} from '@budget/shared';
import type { Prisma } from '@prisma/client';
import { prisma } from '../lib/prisma.js';
import { AppError } from '../lib/error-handler.js';
import type { AuthUser } from '../auth/auth.middleware.js';
import { sendMail } from '../lib/mailer.js';
import { buildSpaceInviteEmail, sharedSpaceLink } from './shared-space-mail.js';

type MemberRow = Prisma.SharedSpaceMemberGetPayload<object>;
type NodeRow = Prisma.SharedSpaceNodeGetPayload<object>;
type TodoRow = Prisma.SharedSpaceTodoItemGetPayload<object>;
type NodeTreeRow = { id: string; parentId: string | null; type: string };

const BASE64 = /^[A-Za-z0-9+/]*={0,2}$/;

/** Decoded bytes of an upload, or an error the person can act on */
export function decodeSpaceFile(content: string): Buffer {
  const clean = content.replace(/\s+/g, '');
  if (!BASE64.test(clean)) throw new AppError('Contenuto del file non valido', 400, 'INVALID_FILE');
  const data = Buffer.from(clean, 'base64');
  if (data.byteLength === 0) throw new AppError('Il file è vuoto', 400, 'INVALID_FILE');
  if (data.byteLength > SHARED_SPACE_FILE_MAX_BYTES) {
    throw new AppError(
      `Il file supera il limite di ${formatSharedSpaceBytes(SHARED_SPACE_FILE_MAX_BYTES)}`,
      400,
      'FILE_TOO_LARGE'
    );
  }
  return data;
}

/** Refuses an upload that would take the space past its total */
export function assertSpaceHasRoom(usedBytes: number, newBytes: number): void {
  if (usedBytes + newBytes > SHARED_SPACE_STORAGE_MAX_BYTES) {
    const left = Math.max(0, SHARED_SPACE_STORAGE_MAX_BYTES - usedBytes);
    throw new AppError(
      `Spazio pieno: restano ${formatSharedSpaceBytes(left)} su ${formatSharedSpaceBytes(SHARED_SPACE_STORAGE_MAX_BYTES)}. Elimina qualche file per caricarne altri.`,
      400,
      'STORAGE_FULL'
    );
  }
}

const NOTIFICATION_WINDOW_DAYS = 30;
const NOTIFICATION_LIMIT = 30;

const normalizeEmail = (email: string | null | undefined) => (email ? email.trim().toLowerCase() : null);
const frontendUrl = () => process.env.FRONTEND_URL || 'http://localhost:5173';
const asNodeType = (value: string): SharedSpaceNodeType =>
  (SHARED_SPACE_NODE_TYPES as readonly string[]).includes(value) ? (value as SharedSpaceNodeType) : 'NOTE';

/** Columns of a node without the note's text, for the tree */
const nodeSummarySelect = {
  id: true,
  spaceId: true,
  parentId: true,
  type: true,
  name: true,
  version: true,
  createdByUserId: true,
  updatedByUserId: true,
  createdAt: true,
  updatedAt: true,
  file: { select: { sizeBytes: true, mimeType: true } },
} satisfies Prisma.SharedSpaceNodeSelect;
type NodeSummaryRow = Prisma.SharedSpaceNodeGetPayload<{ select: typeof nodeSummarySelect }>;

/**
 * Spaces of folders, notes and todo lists shared across Google accounts, the same
 * way as Tricount groups and shared calendars: a member row carries the invited
 * email and is linked to the account on its first visit. Every member sees and
 * edits everything; only the owner removes others or deletes the space.
 */
export class SharedSpaceService {
  // ---------------------------------------------------------------------------
  // Access
  // ---------------------------------------------------------------------------

  private async claimInvitations(user: AuthUser): Promise<void> {
    const email = normalizeEmail(user.email);
    if (!email) return;
    const pending = await prisma.sharedSpaceMember.findMany({ where: { email, userId: null } });
    for (const member of pending) {
      const alreadyIn = await prisma.sharedSpaceMember.findFirst({ where: { spaceId: member.spaceId, userId: user.id } });
      if (alreadyIn) continue;
      await prisma.sharedSpaceMember.update({ where: { id: member.id }, data: { userId: user.id } });
    }
  }

  /** The viewer's member row, or 404 so other spaces stay invisible */
  private async requireMembership(spaceId: string, user: AuthUser): Promise<MemberRow> {
    await this.claimInvitations(user);
    const member = await prisma.sharedSpaceMember.findFirst({ where: { spaceId, userId: user.id } });
    if (!member) throw new AppError('Spazio non trovato', 404, 'NOT_FOUND');
    return member;
  }

  private async requireMember(spaceId: string, memberId: string): Promise<MemberRow> {
    const member = await prisma.sharedSpaceMember.findFirst({ where: { id: memberId, spaceId } });
    if (!member) throw new AppError('Persona non trovata', 404, 'NOT_FOUND');
    return member;
  }

  private async requireNode(spaceId: string, nodeId: string): Promise<NodeRow> {
    const node = await prisma.sharedSpaceNode.findFirst({ where: { id: nodeId, spaceId } });
    if (!node) throw new AppError('Elemento non trovato', 404, 'NOT_FOUND');
    return node;
  }

  private async requireNodeOfType(spaceId: string, nodeId: string, type: SharedSpaceNodeType): Promise<NodeRow> {
    const node = await this.requireNode(spaceId, nodeId);
    if (node.type !== type) throw new AppError('Elemento non valido', 400, 'WRONG_TYPE');
    return node;
  }

  /** A folder of this space to put something in, or null for the top level */
  private async requireFolder(spaceId: string, parentId: string | null | undefined): Promise<string | null> {
    if (!parentId) return null;
    const parent = await prisma.sharedSpaceNode.findFirst({ where: { id: parentId, spaceId } });
    if (!parent || parent.type !== 'FOLDER') throw new AppError('Cartella non trovata', 404, 'NOT_FOUND');
    return parent.id;
  }

  private tree(spaceId: string): Promise<NodeTreeRow[]> {
    return prisma.sharedSpaceNode.findMany({ where: { spaceId }, select: { id: true, parentId: true, type: true } });
  }

  private async nameByUser(spaceId: string): Promise<Map<string, string>> {
    const members = await prisma.sharedSpaceMember.findMany({ where: { spaceId, userId: { not: null } } });
    return new Map(members.map((m) => [m.userId!, m.displayName]));
  }

  private async touchNode(nodeId: string, user: AuthUser): Promise<void> {
    await prisma.sharedSpaceNode.update({ where: { id: nodeId }, data: { updatedByUserId: user.id } });
  }

  // ---------------------------------------------------------------------------
  // Spaces
  // ---------------------------------------------------------------------------

  async listSpaces(user: AuthUser): Promise<SharedSpaceSummaryDTO[]> {
    await this.claimInvitations(user);
    const spaces = await prisma.sharedSpace.findMany({
      where: { members: { some: { userId: user.id } } },
      include: { _count: { select: { members: true, nodes: true } } },
      orderBy: { createdAt: 'asc' },
    });
    return spaces.map((s) => ({
      id: s.id,
      name: s.name,
      memberCount: s._count.members,
      isOwner: s.ownerUserId === user.id,
      nodeCount: s._count.nodes,
    }));
  }

  async getSpace(spaceId: string, user: AuthUser): Promise<SharedSpaceDTO> {
    const me = await this.requireMembership(spaceId, user);
    // Opening the space (and the page's polling while it stays open) clears its news on the bell
    await prisma.sharedSpaceMember.update({ where: { id: me.id }, data: { lastSeenAt: new Date() } });
    const space = await prisma.sharedSpace.findUniqueOrThrow({
      where: { id: spaceId },
      include: { members: { orderBy: { createdAt: 'asc' } } },
    });
    const [nodes, openTodos, allTodos, storageUsedBytes] = await Promise.all([
      prisma.sharedSpaceNode.findMany({ where: { spaceId }, select: nodeSummarySelect, orderBy: { name: 'asc' } }),
      prisma.sharedSpaceTodoItem.groupBy({ by: ['nodeId'], where: { node: { spaceId }, done: false }, _count: true }),
      prisma.sharedSpaceTodoItem.groupBy({ by: ['nodeId'], where: { node: { spaceId } }, _count: true }),
      this.storageUsed(spaceId),
    ]);
    const open = new Map(openTodos.map((t) => [t.nodeId, t._count]));
    const total = new Map(allTodos.map((t) => [t.nodeId, t._count]));
    const names = new Map(space.members.filter((m) => m.userId).map((m) => [m.userId!, m.displayName]));
    return {
      id: space.id,
      name: space.name,
      members: space.members.map((m) => this.toMemberDTO(m, space.ownerUserId, user.id)),
      myMemberId: me.id,
      isOwner: space.ownerUserId === user.id,
      nodes: nodes.map((n) => this.toNodeDTO(n, names, open.get(n.id) ?? 0, total.get(n.id) ?? 0)),
      storageUsedBytes,
      storageMaxBytes: SHARED_SPACE_STORAGE_MAX_BYTES,
    };
  }

  async createSpace(user: AuthUser, data: CreateSharedSpaceDTO): Promise<SharedSpaceCreatedDTO> {
    const myEmail = normalizeEmail(user.email);
    const seen = new Set<string>(myEmail ? [myEmail] : []);
    const others = (data.members ?? []).filter((m) => {
      const email = normalizeEmail(m.email)!;
      if (seen.has(email)) return false;
      seen.add(email);
      return true;
    });
    const space = await prisma.sharedSpace.create({
      data: {
        name: data.name,
        ownerUserId: user.id,
        members: {
          create: [
            { displayName: data.myName, email: myEmail, userId: user.id, lastSeenAt: new Date() },
            ...others.map((m) => ({ displayName: m.displayName, email: normalizeEmail(m.email), invitedByUserId: user.id })),
          ],
        },
      },
      include: { members: true },
    });
    const invites: SharedSpaceInviteResultDTO[] = [];
    for (const member of space.members) {
      if (member.email && member.userId !== user.id) invites.push(await this.sendInvite(space.id, member.id, user));
    }
    return { id: space.id, invites };
  }

  async renameSpace(spaceId: string, user: AuthUser, name: string): Promise<void> {
    await this.requireMembership(spaceId, user);
    await prisma.sharedSpace.update({ where: { id: spaceId }, data: { name } });
  }

  /** Owner only: members, folders, notes and lists go with it (FK cascade) */
  async deleteSpace(spaceId: string, user: AuthUser): Promise<void> {
    await this.requireMembership(spaceId, user);
    const space = await prisma.sharedSpace.findUniqueOrThrow({ where: { id: spaceId } });
    if (space.ownerUserId !== user.id) {
      throw new AppError('Solo chi ha creato lo spazio può eliminarlo', 403, 'FORBIDDEN');
    }
    await prisma.sharedSpace.delete({ where: { id: spaceId } });
  }

  // ---------------------------------------------------------------------------
  // Members
  // ---------------------------------------------------------------------------

  async addMember(spaceId: string, user: AuthUser, data: CreateSharedSpaceMemberDTO): Promise<SharedSpaceMemberCreatedDTO> {
    await this.requireMembership(spaceId, user);
    const email = normalizeEmail(data.email)!;
    const taken = await prisma.sharedSpaceMember.findFirst({ where: { spaceId, email } });
    if (taken) throw new AppError(`${email} è già nello spazio`, 409, 'EMAIL_TAKEN');
    const member = await prisma.sharedSpaceMember.create({
      data: { spaceId, displayName: data.displayName, email, invitedByUserId: user.id },
    });
    return { id: member.id, invite: await this.sendInvite(spaceId, member.id, user) };
  }

  async inviteMember(spaceId: string, memberId: string, user: AuthUser): Promise<SharedSpaceInviteResultDTO> {
    await this.requireMembership(spaceId, user);
    const member = await this.requireMember(spaceId, memberId);
    if (!member.email) throw new AppError('Questa persona non ha una email', 400, 'NO_EMAIL');
    return this.sendInvite(spaceId, memberId, user);
  }

  private async sendInvite(spaceId: string, memberId: string, user: AuthUser): Promise<SharedSpaceInviteResultDTO> {
    const space = await prisma.sharedSpace.findUniqueOrThrow({ where: { id: spaceId }, include: { members: true } });
    const member = space.members.find((m) => m.id === memberId)!;
    const inviterName = space.members.find((m) => m.userId === user.id)?.displayName || user.name || user.email;
    const link = sharedSpaceLink(frontendUrl(), spaceId);
    const mail = buildSpaceInviteEmail({
      inviterName,
      inviteeName: member.displayName,
      inviteeEmail: member.email!,
      spaceName: space.name,
      link,
    });
    const result = await sendMail({ to: member.email!, replyTo: user.email, fromName: inviterName, ...mail });
    return { status: result.status, email: member.email!, link, ...(result.error ? { error: result.error } : {}) };
  }

  /** The owner removes anyone else; everyone else can only leave */
  async removeMember(spaceId: string, memberId: string, user: AuthUser): Promise<void> {
    const me = await this.requireMembership(spaceId, user);
    const member = await this.requireMember(spaceId, memberId);
    const space = await prisma.sharedSpace.findUniqueOrThrow({ where: { id: spaceId } });
    if (member.userId === space.ownerUserId) {
      throw new AppError('Chi ha creato lo spazio non può essere rimosso', 400, 'OWNER_MEMBER');
    }
    if (space.ownerUserId !== user.id && member.id !== me.id) {
      throw new AppError('Solo chi ha creato lo spazio può rimuovere altre persone', 403, 'FORBIDDEN');
    }
    await prisma.sharedSpaceMember.delete({ where: { id: memberId } });
  }

  // ---------------------------------------------------------------------------
  // Tree: folders, notes, lists
  // ---------------------------------------------------------------------------

  async createNode(spaceId: string, user: AuthUser, data: CreateSharedSpaceNodeDTO): Promise<{ id: string }> {
    await this.requireMembership(spaceId, user);
    const parentId = await this.requireFolder(spaceId, data.parentId);
    const nodes = await this.tree(spaceId);
    if (nodes.length >= SHARED_SPACE_MAX_NODES) {
      throw new AppError(`Uno spazio può contenere al massimo ${SHARED_SPACE_MAX_NODES} elementi`, 400, 'TOO_MANY_NODES');
    }
    if (data.type === 'FOLDER' && sharedSpaceDepth(nodes, parentId) >= SHARED_SPACE_MAX_DEPTH) {
      throw new AppError(`Al massimo ${SHARED_SPACE_MAX_DEPTH} livelli di cartelle`, 400, 'TOO_DEEP');
    }
    const node = await prisma.sharedSpaceNode.create({
      data: {
        spaceId,
        parentId,
        type: data.type,
        name: data.name,
        content: data.type === 'NOTE' ? '' : null,
        createdByUserId: user.id,
        updatedByUserId: user.id,
      },
    });
    return { id: node.id };
  }

  async getNode(spaceId: string, nodeId: string, user: AuthUser): Promise<SharedSpaceItemDTO> {
    await this.requireMembership(spaceId, user);
    const node = await prisma.sharedSpaceNode.findFirst({
      where: { id: nodeId, spaceId },
      select: { ...nodeSummarySelect, content: true },
    });
    if (!node) throw new AppError('Elemento non trovato', 404, 'NOT_FOUND');
    const [names, todos] = await Promise.all([
      this.nameByUser(spaceId),
      node.type === 'TODO'
        ? prisma.sharedSpaceTodoItem.findMany({ where: { nodeId }, orderBy: [{ position: 'asc' }, { createdAt: 'asc' }] })
        : Promise.resolve([] as TodoRow[]),
    ]);
    const open = todos.filter((t) => !t.done).length;
    return {
      ...this.toNodeDTO(node, names, open, todos.length),
      content: node.type === 'NOTE' ? node.content ?? '' : null,
      version: node.version,
      todos: todos.map((t) => this.toTodoDTO(t, names)),
    };
  }

  /** Rename and/or move; a folder cannot go inside itself or past the depth limit */
  async updateNode(spaceId: string, nodeId: string, user: AuthUser, data: UpdateSharedSpaceNodeDTO): Promise<void> {
    await this.requireMembership(spaceId, user);
    const node = await this.requireNode(spaceId, nodeId);
    let parentId = node.parentId;
    if (data.parentId !== undefined) {
      parentId = await this.requireFolder(spaceId, data.parentId);
      if (parentId) {
        const nodes = await this.tree(spaceId);
        if (sharedSpaceSubtreeIds(nodes, nodeId).has(parentId)) {
          throw new AppError('Non puoi spostare una cartella dentro se stessa', 400, 'MOVE_INTO_ITSELF');
        }
        if (sharedSpaceDepth(nodes, parentId) + 1 + sharedSpaceSubtreeHeight(nodes, nodeId) > SHARED_SPACE_MAX_DEPTH) {
          throw new AppError(`Al massimo ${SHARED_SPACE_MAX_DEPTH} livelli di cartelle`, 400, 'TOO_DEEP');
        }
      }
    }
    await prisma.sharedSpaceNode.update({
      where: { id: nodeId },
      data: { ...(data.name !== undefined ? { name: data.name } : {}), parentId, updatedByUserId: user.id },
    });
  }

  /** Deletes a folder with everything inside it (FK cascade) */
  async deleteNode(spaceId: string, nodeId: string, user: AuthUser): Promise<void> {
    await this.requireMembership(spaceId, user);
    await this.requireNode(spaceId, nodeId);
    await prisma.sharedSpaceNode.delete({ where: { id: nodeId } });
  }

  // ---------------------------------------------------------------------------
  // Files
  // ---------------------------------------------------------------------------

  private async storageUsed(spaceId: string): Promise<number> {
    const { _sum } = await prisma.sharedSpaceFile.aggregate({ where: { spaceId }, _sum: { sizeBytes: true } });
    return _sum.sizeBytes ?? 0;
  }

  /** A new FILE node with its bytes, within the per-file and per-space limits */
  async uploadFile(spaceId: string, user: AuthUser, input: UploadSharedSpaceFileDTO): Promise<{ id: string }> {
    await this.requireMembership(spaceId, user);
    const parentId = await this.requireFolder(spaceId, input.parentId);
    const data = decodeSpaceFile(input.content);
    const count = await prisma.sharedSpaceNode.count({ where: { spaceId } });
    if (count >= SHARED_SPACE_MAX_NODES) {
      throw new AppError(`Uno spazio può contenere al massimo ${SHARED_SPACE_MAX_NODES} elementi`, 400, 'TOO_MANY_NODES');
    }
    // Serializable: two uploads at once cannot both squeeze under the cap
    const node = await prisma.$transaction(
      async (tx) => {
        const { _sum } = await tx.sharedSpaceFile.aggregate({ where: { spaceId }, _sum: { sizeBytes: true } });
        assertSpaceHasRoom(_sum.sizeBytes ?? 0, data.byteLength);
        return tx.sharedSpaceNode.create({
          data: {
            spaceId,
            parentId,
            type: 'FILE',
            name: input.fileName,
            createdByUserId: user.id,
            updatedByUserId: user.id,
            file: {
              create: {
                spaceId,
                fileName: input.fileName,
                mimeType: input.mimeType,
                sizeBytes: data.byteLength,
                data,
                uploadedByUserId: user.id,
              },
            },
          },
        });
      },
      { isolationLevel: 'Serializable' }
    );
    return { id: node.id };
  }

  /** The bytes, with the name the node has now (it may have been renamed) */
  async getFile(
    spaceId: string,
    nodeId: string,
    user: AuthUser
  ): Promise<{ fileName: string; mimeType: string; data: Uint8Array }> {
    await this.requireMembership(spaceId, user);
    const node = await this.requireNodeOfType(spaceId, nodeId, 'FILE');
    const file = await prisma.sharedSpaceFile.findUnique({ where: { nodeId } });
    if (!file) throw new AppError('File non trovato', 404, 'NOT_FOUND');
    return { fileName: node.name, mimeType: file.mimeType, data: file.data };
  }

  // ---------------------------------------------------------------------------
  // Notes
  // ---------------------------------------------------------------------------

  /**
   * Saves only if nobody saved since the version the editor started from, so two
   * people typing at once never silently overwrite each other.
   */
  async saveNote(
    spaceId: string,
    nodeId: string,
    user: AuthUser,
    content: string,
    version: number
  ): Promise<SharedSpaceNoteSavedDTO> {
    await this.requireMembership(spaceId, user);
    await this.requireNodeOfType(spaceId, nodeId, 'NOTE');
    const { count } = await prisma.sharedSpaceNode.updateMany({
      where: { id: nodeId, spaceId, version },
      data: { content, version: { increment: 1 }, updatedByUserId: user.id },
    });
    if (count === 0) {
      throw new AppError('Qualcun altro ha modificato la nota nel frattempo', 409, 'NOTE_CONFLICT');
    }
    const saved = await prisma.sharedSpaceNode.findUniqueOrThrow({ where: { id: nodeId } });
    return { version: saved.version, updatedAt: saved.updatedAt.toISOString() };
  }

  // ---------------------------------------------------------------------------
  // Todo lists
  // ---------------------------------------------------------------------------

  async addTodo(spaceId: string, nodeId: string, user: AuthUser, text: string): Promise<{ id: string }> {
    await this.requireMembership(spaceId, user);
    await this.requireNodeOfType(spaceId, nodeId, 'TODO');
    const [count, last] = await Promise.all([
      prisma.sharedSpaceTodoItem.count({ where: { nodeId } }),
      prisma.sharedSpaceTodoItem.findFirst({ where: { nodeId }, orderBy: { position: 'desc' } }),
    ]);
    if (count >= SHARED_SPACE_MAX_TODO_ITEMS) {
      throw new AppError(`Una lista può avere al massimo ${SHARED_SPACE_MAX_TODO_ITEMS} voci`, 400, 'TOO_MANY_TODOS');
    }
    const item = await prisma.sharedSpaceTodoItem.create({
      data: { nodeId, text, position: (last?.position ?? 0) + 1, createdByUserId: user.id },
    });
    await this.touchNode(nodeId, user);
    return { id: item.id };
  }

  async updateTodo(
    spaceId: string,
    nodeId: string,
    itemId: string,
    user: AuthUser,
    data: UpdateSharedSpaceTodoDTO
  ): Promise<void> {
    await this.requireMembership(spaceId, user);
    await this.requireNodeOfType(spaceId, nodeId, 'TODO');
    const item = await this.requireTodo(nodeId, itemId);
    const doneChanged = data.done !== undefined && data.done !== item.done;
    await prisma.sharedSpaceTodoItem.update({
      where: { id: itemId },
      data: {
        ...(data.text !== undefined ? { text: data.text } : {}),
        ...(doneChanged
          ? data.done
            ? { done: true, doneByUserId: user.id, doneAt: new Date() }
            : { done: false, doneByUserId: null, doneAt: null }
          : {}),
      },
    });
    await this.touchNode(nodeId, user);
  }

  async deleteTodo(spaceId: string, nodeId: string, itemId: string, user: AuthUser): Promise<void> {
    await this.requireMembership(spaceId, user);
    await this.requireNodeOfType(spaceId, nodeId, 'TODO');
    await this.requireTodo(nodeId, itemId);
    await prisma.sharedSpaceTodoItem.delete({ where: { id: itemId } });
    await this.touchNode(nodeId, user);
  }

  /** Clears the ticked items of a list in one go */
  async clearDoneTodos(spaceId: string, nodeId: string, user: AuthUser): Promise<{ deleted: number }> {
    await this.requireMembership(spaceId, user);
    await this.requireNodeOfType(spaceId, nodeId, 'TODO');
    const { count } = await prisma.sharedSpaceTodoItem.deleteMany({ where: { nodeId, done: true } });
    if (count) await this.touchNode(nodeId, user);
    return { deleted: count };
  }

  private async requireTodo(nodeId: string, itemId: string): Promise<TodoRow> {
    const item = await prisma.sharedSpaceTodoItem.findFirst({ where: { id: itemId, nodeId } });
    if (!item) throw new AppError('Voce non trovata', 404, 'NOT_FOUND');
    return item;
  }

  // ---------------------------------------------------------------------------
  // In-app bell
  // ---------------------------------------------------------------------------

  /** Invitations and folders, notes or lists others added in the viewer's spaces over the last month */
  async listNotifications(user: AuthUser): Promise<SharedSpaceNotificationsDTO> {
    await this.claimInvitations(user);
    const memberships = await prisma.sharedSpaceMember.findMany({
      where: { userId: user.id },
      include: { space: { include: { members: true } } },
    });
    if (memberships.length === 0) return { unreadCount: 0, items: [] };

    const since = new Date(Date.now() - NOTIFICATION_WINDOW_DAYS * 24 * 60 * 60 * 1000);
    // Before the first visit the baseline is the invitation itself
    const seenAt = (m: MemberRow) => m.lastSeenAt ?? m.createdAt;
    const byOthers = { createdByUserId: { not: user.id } };
    const [nodes, unreadNodes] = await Promise.all([
      prisma.sharedSpaceNode.findMany({
        where: { spaceId: { in: memberships.map((m) => m.spaceId) }, createdAt: { gte: since }, ...byOthers },
        select: { id: true, spaceId: true, type: true, name: true, createdByUserId: true, createdAt: true },
        orderBy: { createdAt: 'desc' },
        take: NOTIFICATION_LIMIT,
      }),
      prisma.sharedSpaceNode.count({
        where: { ...byOthers, OR: memberships.map((m) => ({ spaceId: m.spaceId, createdAt: { gt: seenAt(m) } })) },
      }),
    ]);

    const nameIn = (members: MemberRow[], userId: string | null) =>
      members.find((m) => m.userId && m.userId === userId)?.displayName ?? 'Qualcuno';
    const membershipBySpace = new Map(memberships.map((m) => [m.spaceId, m]));

    const invites: SharedSpaceNotificationDTO[] = memberships
      .filter((m) => m.invitedByUserId && m.invitedByUserId !== user.id && m.createdAt >= since)
      .map((m) => ({
        id: m.id,
        kind: 'INVITE',
        spaceId: m.spaceId,
        spaceName: m.space.name,
        authorName: nameIn(m.space.members, m.invitedByUserId),
        nodeType: null,
        name: null,
        createdAt: m.createdAt.toISOString(),
        unread: m.lastSeenAt === null,
      }));

    const nodeItems: SharedSpaceNotificationDTO[] = nodes.map((n) => {
      const membership = membershipBySpace.get(n.spaceId)!;
      return {
        id: n.id,
        kind: 'NODE',
        spaceId: n.spaceId,
        spaceName: membership.space.name,
        authorName: nameIn(membership.space.members, n.createdByUserId),
        nodeType: asNodeType(n.type),
        name: n.name,
        createdAt: n.createdAt.toISOString(),
        unread: n.createdAt > seenAt(membership),
      };
    });

    const items = [...invites, ...nodeItems]
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
      .slice(0, NOTIFICATION_LIMIT);
    return { unreadCount: unreadNodes + invites.filter((i) => i.unread).length, items };
  }

  async markNotificationsSeen(user: AuthUser, spaceId?: string): Promise<void> {
    await prisma.sharedSpaceMember.updateMany({
      where: { userId: user.id, ...(spaceId ? { spaceId } : {}) },
      data: { lastSeenAt: new Date() },
    });
  }

  // ---------------------------------------------------------------------------
  // Mapping
  // ---------------------------------------------------------------------------

  private toMemberDTO(m: MemberRow, ownerUserId: string, viewerId: string): SharedSpaceMemberDTO {
    return {
      id: m.id,
      displayName: m.displayName,
      email: m.email,
      isOwner: m.userId === ownerUserId,
      hasJoined: m.userId !== null,
      isMe: m.userId === viewerId,
    };
  }

  private toNodeDTO(
    n: NodeSummaryRow,
    names: Map<string, string>,
    todoOpen: number,
    todoTotal: number
  ): SharedSpaceNodeDTO {
    return {
      id: n.id,
      parentId: n.parentId,
      type: asNodeType(n.type),
      name: n.name,
      todoOpen,
      todoTotal,
      fileSize: n.file?.sizeBytes ?? null,
      fileMimeType: n.file?.mimeType ?? null,
      createdByName: n.createdByUserId ? names.get(n.createdByUserId) ?? null : null,
      updatedByName: n.updatedByUserId ? names.get(n.updatedByUserId) ?? null : null,
      createdAt: n.createdAt.toISOString(),
      updatedAt: n.updatedAt.toISOString(),
    };
  }

  private toTodoDTO(t: TodoRow, names: Map<string, string>): SharedSpaceTodoItemDTO {
    return {
      id: t.id,
      text: t.text,
      done: t.done,
      position: t.position,
      doneByName: t.doneByUserId ? names.get(t.doneByUserId) ?? null : null,
      doneAt: t.doneAt ? t.doneAt.toISOString() : null,
    };
  }
}

export const sharedSpaceService = new SharedSpaceService();
