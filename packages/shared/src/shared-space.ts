import { z } from 'zod';
import type { TricountInviteResultDTO } from './tricount-types';

// =============================================================================
// Shared spaces ("Condivisi") - folders, notes and todo lists shared with
// Google accounts invited by email, like Tricount groups and shared calendars
// =============================================================================

/** What a node of a space's tree can be. Tables come in a later phase. */
export const SHARED_SPACE_NODE_TYPES = ['FOLDER', 'NOTE', 'TODO', 'FILE'] as const;
export type SharedSpaceNodeType = (typeof SHARED_SPACE_NODE_TYPES)[number];
/** Created empty from a name; a FILE only comes from an upload */
export const SHARED_SPACE_CREATABLE_NODE_TYPES = ['FOLDER', 'NOTE', 'TODO'] as const;

/**
 * Files live in Postgres (like Tricount receipts), so both limits keep the
 * database small: one file at most 10 MB, a whole space at most 100 MB.
 */
export const SHARED_SPACE_FILE_MAX_BYTES = 10 * 1024 * 1024;
export const SHARED_SPACE_STORAGE_MAX_BYTES = 100 * 1024 * 1024;
export const SHARED_SPACE_FILE_NAME_MAX_LENGTH = 120;
/** Shown in the page (images) or in a PDF viewer; everything else is only downloaded */
export const SHARED_SPACE_PREVIEW_MIME_TYPES = [
  'image/jpeg',
  'image/png',
  'image/webp',
  'image/gif',
  'application/pdf',
] as const;

export const SHARED_SPACE_NOTE_MAX_LENGTH = 50_000;
export const SHARED_SPACE_TODO_TEXT_MAX_LENGTH = 300;
/** Enough for any real use, few enough that a loop cannot fill a table */
export const SHARED_SPACE_MAX_NODES = 1000;
export const SHARED_SPACE_MAX_TODO_ITEMS = 500;
/** Folders inside folders: deep enough to organise, shallow enough to read a breadcrumb */
export const SHARED_SPACE_MAX_DEPTH = 8;

export interface SharedSpaceMemberDTO {
  id: string;
  displayName: string;
  /** Google account email that may open the space */
  email: string | null;
  isOwner: boolean;
  /** True once someone has logged in with that email */
  hasJoined: boolean;
  isMe: boolean;
}

/** A folder, note or list as it appears in the tree, without its content */
export interface SharedSpaceNodeDTO {
  id: string;
  /** Null at the top level of the space */
  parentId: string | null;
  type: SharedSpaceNodeType;
  name: string;
  /** TODO only: items still to do and all items */
  todoOpen: number;
  todoTotal: number;
  /** FILE only */
  fileSize: number | null;
  fileMimeType: string | null;
  createdByName: string | null;
  updatedByName: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface SharedSpaceTodoItemDTO {
  id: string;
  text: string;
  done: boolean;
  position: number;
  /** Who ticked it, as they appear in the space */
  doneByName: string | null;
  doneAt: string | null;
}

/** One node opened: the note's text or the list's items */
export interface SharedSpaceItemDTO extends SharedSpaceNodeDTO {
  /** NOTE only */
  content: string | null;
  /** Grows with every saved edit of the note; a save must quote the version it started from */
  version: number;
  /** TODO only */
  todos: SharedSpaceTodoItemDTO[];
}

export interface SharedSpaceSummaryDTO {
  id: string;
  name: string;
  memberCount: number;
  isOwner: boolean;
  nodeCount: number;
}

export interface SharedSpaceDTO {
  id: string;
  name: string;
  members: SharedSpaceMemberDTO[];
  myMemberId: string;
  isOwner: boolean;
  /** The whole tree, flat: folders, notes, lists and files with their parentId */
  nodes: SharedSpaceNodeDTO[];
  /** Bytes of all the space's files, against SHARED_SPACE_STORAGE_MAX_BYTES */
  storageUsedBytes: number;
  storageMaxBytes: number;
}

export interface CreateSharedSpaceDTO {
  name: string;
  /** How the creator appears in the space */
  myName: string;
  members?: { displayName: string; email: string }[];
}

export interface CreateSharedSpaceMemberDTO {
  displayName: string;
  email: string;
}

export interface CreateSharedSpaceNodeDTO {
  type: SharedSpaceNodeType;
  name: string;
  parentId?: string | null;
}

/** Rename and/or move (parentId null moves to the top level) */
export interface UpdateSharedSpaceNodeDTO {
  name?: string;
  parentId?: string | null;
}

export interface UploadSharedSpaceFileDTO {
  fileName: string;
  /** As the browser reported it; stored only as a hint for preview and download */
  mimeType: string;
  /** The file, base64 encoded */
  content: string;
  parentId?: string | null;
}

export interface SaveSharedSpaceNoteDTO {
  content: string;
  /** The version the edit started from */
  version: number;
}

export interface SharedSpaceNoteSavedDTO {
  version: number;
  updatedAt: string;
}

export interface CreateSharedSpaceTodoDTO {
  text: string;
}

export interface UpdateSharedSpaceTodoDTO {
  text?: string;
  done?: boolean;
}

/** Same outcome as a Tricount invitation: sent, not configured or failed, with a link to share by hand */
export type SharedSpaceInviteResultDTO = TricountInviteResultDTO;

export interface SharedSpaceCreatedDTO {
  id: string;
  invites: SharedSpaceInviteResultDTO[];
}

export interface SharedSpaceMemberCreatedDTO {
  id: string;
  invite: SharedSpaceInviteResultDTO;
}

/** An invitation to a space, or a folder, note or list someone else added, for the in-app bell */
export interface SharedSpaceNotificationDTO {
  /** Node id, or member id for an invitation */
  id: string;
  kind: 'INVITE' | 'NODE';
  spaceId: string;
  spaceName: string;
  authorName: string;
  /** NODE only */
  nodeType: SharedSpaceNodeType | null;
  name: string | null;
  createdAt: string;
  unread: boolean;
}

export interface SharedSpaceNotificationsDTO {
  unreadCount: number;
  items: SharedSpaceNotificationDTO[];
}

// -----------------------------------------------------------------------------
// Tree helpers (used by the backend to refuse cycles and by the page for breadcrumbs)
// -----------------------------------------------------------------------------

interface TreeNode {
  id: string;
  parentId: string | null;
}

/** The node's ancestors from the top level down to its parent */
export function sharedSpaceAncestors<T extends TreeNode>(nodes: T[], nodeId: string | null): T[] {
  const byId = new Map(nodes.map((n) => [n.id, n]));
  const path: T[] = [];
  const seen = new Set<string>();
  let current = nodeId ? byId.get(nodeId)?.parentId ?? null : null;
  while (current && !seen.has(current)) {
    seen.add(current);
    const node = byId.get(current);
    if (!node) break;
    path.unshift(node);
    current = node.parentId;
  }
  return path;
}

/** Ids of the node and everything inside it */
export function sharedSpaceSubtreeIds(nodes: TreeNode[], nodeId: string): Set<string> {
  const children = new Map<string | null, string[]>();
  for (const n of nodes) children.set(n.parentId, [...(children.get(n.parentId) ?? []), n.id]);
  const ids = new Set<string>();
  const stack = [nodeId];
  while (stack.length) {
    const id = stack.pop()!;
    if (ids.has(id)) continue;
    ids.add(id);
    stack.push(...(children.get(id) ?? []));
  }
  return ids;
}

/** Levels of folders below the top: 0 for a node at the top level */
export function sharedSpaceDepth(nodes: TreeNode[], nodeId: string | null): number {
  return nodeId ? sharedSpaceAncestors(nodes, nodeId).length + 1 : 0;
}

/** How deep the subtree under a node goes: 0 for a leaf */
export function sharedSpaceSubtreeHeight(nodes: TreeNode[], nodeId: string): number {
  const children = nodes.filter((n) => n.parentId === nodeId);
  return children.length ? 1 + Math.max(...children.map((c) => sharedSpaceSubtreeHeight(nodes, c.id))) : 0;
}

// -----------------------------------------------------------------------------
// Schemas
// -----------------------------------------------------------------------------

const nameSchema = z.string().trim().min(1, 'Inserisci un nome').max(60);
const nodeNameSchema = z.string().trim().min(1, 'Inserisci un nome').max(120);
const emailSchema = z.string().trim().toLowerCase().email('Email non valida').max(200);

export const sharedSpaceIdSchema = z.string().trim().min(1).max(80);

export const createSharedSpaceSchema = z.object({
  name: nameSchema,
  myName: nameSchema,
  members: z
    .array(z.object({ displayName: nameSchema, email: emailSchema }))
    .max(20)
    .optional(),
});

export const renameSharedSpaceSchema = z.object({ name: nameSchema });

export const createSharedSpaceMemberSchema = z.object({
  displayName: nameSchema,
  email: emailSchema,
});

export const createSharedSpaceNodeSchema = z.object({
  type: z.enum(SHARED_SPACE_CREATABLE_NODE_TYPES),
  name: nodeNameSchema,
  parentId: sharedSpaceIdSchema.nullable().optional(),
});

export const updateSharedSpaceNodeSchema = z
  .object({
    name: nodeNameSchema.optional(),
    parentId: sharedSpaceIdSchema.nullable().optional(),
  })
  .refine((data) => data.name !== undefined || data.parentId !== undefined, { message: 'Niente da modificare' });

export const uploadSharedSpaceFileSchema = z.object({
  fileName: z
    .string()
    .trim()
    .min(1, 'Nome del file mancante')
    .transform((name) => name.replace(/[\\/\u0000-\u001f]/g, '_').slice(0, SHARED_SPACE_FILE_NAME_MAX_LENGTH)),
  mimeType: z
    .string()
    .trim()
    .max(120)
    .transform((type) => (/^[\w.+-]+\/[\w.+-]+$/.test(type) ? type.toLowerCase() : 'application/octet-stream')),
  // Cheap upper bound on the encoded text; the decoded size is checked server-side
  content: z
    .string()
    .min(1, 'Il file è vuoto')
    .max(Math.ceil((SHARED_SPACE_FILE_MAX_BYTES * 4) / 3) + 4096, 'Il file è troppo grande'),
  parentId: sharedSpaceIdSchema.nullable().optional(),
});

/** "2,4 MB", "830 KB" */
export function formatSharedSpaceBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (Math.round(bytes / 1024) < 1024) return `${Math.round(bytes / 1024)} KB`;
  const mb = bytes / (1024 * 1024);
  return `${mb.toLocaleString('it-IT', { maximumFractionDigits: mb < 100 ? 1 : 0 })} MB`;
}

export const saveSharedSpaceNoteSchema = z.object({
  content: z.string().max(SHARED_SPACE_NOTE_MAX_LENGTH, 'La nota è troppo lunga'),
  version: z.number().int().min(0),
});

const todoTextSchema = z
  .string()
  .trim()
  .min(1, 'Scrivi qualcosa')
  .max(SHARED_SPACE_TODO_TEXT_MAX_LENGTH);

export const createSharedSpaceTodoSchema = z.object({ text: todoTextSchema });

export const updateSharedSpaceTodoSchema = z
  .object({ text: todoTextSchema.optional(), done: z.boolean().optional() })
  .refine((data) => data.text !== undefined || data.done !== undefined, { message: 'Niente da modificare' });

export const markSharedSpaceNotificationsSeenSchema = z.object({
  spaceId: sharedSpaceIdSchema.optional(),
});
