import type { Category } from './constants';
import type { TricountReceiptDTO } from './tricount-receipt';

/** EXPENSE splits a cost among participants; TRANSFER is money given back to settle up */
export const TRICOUNT_ENTRY_KINDS = ['EXPENSE', 'TRANSFER'] as const;
export type TricountEntryKind = (typeof TRICOUNT_ENTRY_KINDS)[number];

/**
 * How an expense is split: EQUAL among the participants, exact AMOUNTS,
 * SHARES (weights, e.g. 2 + 1) or PERCENT. Shares always hold the resulting amounts.
 */
export const TRICOUNT_SPLIT_MODES = ['EQUAL', 'AMOUNTS', 'SHARES', 'PERCENT'] as const;
export type TricountSplitMode = (typeof TRICOUNT_SPLIT_MODES)[number];

export interface TricountWeightDTO {
  memberId: string;
  /** Number of shares (SHARES) or percentage (PERCENT) */
  weight: number;
}

export interface TricountMemberDTO {
  id: string;
  displayName: string;
  /** Google account email that may open the group; null for a name-only participant */
  email: string | null;
  isOwner: boolean;
  /** True once someone has logged in with that email */
  hasJoined: boolean;
  /** True for the member that is the current viewer */
  isMe: boolean;
  /** When on, this member's share of each expense is copied into their own Dashboard */
  syncToDashboard: boolean;
  /** When on, this member gets an email when someone else adds an expense or a reimbursement */
  emailNotifications: boolean;
}

export interface TricountShareDTO {
  memberId: string;
  amount: number;
  /** Shares or percentage this amount came from, for SHARES and PERCENT splits */
  weight?: number | null;
}

export interface TricountEntryDTO {
  id: string;
  groupId: string;
  kind: TricountEntryKind;
  label: string;
  amount: number;
  date: string; // YYYY-MM-DD
  paidByMemberId: string;
  /** Budget category used for the Dashboard copy */
  category: Category;
  notes: string | null;
  splitMode: TricountSplitMode;
  shares: TricountShareDTO[];
  createdByName: string | null;
  createdAt: string;
  /** Photo of the receipt, when someone attached one (metadata only) */
  receipt: TricountReceiptDTO | null;
}

export interface TricountBalanceDTO {
  memberId: string;
  paid: number;
  owed: number;
  /** Positive: the group owes this member; negative: this member owes the group */
  balance: number;
}

export interface TricountSettlementDTO {
  fromMemberId: string;
  toMemberId: string;
  amount: number;
}

export interface TricountGroupSummaryDTO {
  id: string;
  name: string;
  /** Free-text note about the whole group, shared by all members */
  note: string | null;
  memberCount: number;
  totalSpent: number;
  myBalance: number;
  updatedAt: string;
}

export interface TricountGroupDTO {
  id: string;
  name: string;
  note: string | null;
  noteUpdatedAt: string | null;
  /** Who last wrote the note, as they appear in the group */
  noteUpdatedByName: string | null;
  members: TricountMemberDTO[];
  entries: TricountEntryDTO[];
  balances: TricountBalanceDTO[];
  settlements: TricountSettlementDTO[];
  totalSpent: number;
  myMemberId: string;
}

export interface CreateTricountGroupDTO {
  name: string;
  /** How the creator appears in the group */
  myName: string;
  members?: { displayName: string; email?: string | null }[];
}

export interface UpdateTricountGroupDTO {
  name: string;
}

export interface UpdateTricountGroupNoteDTO {
  /** Blank or null clears the note */
  note: string | null;
}

export interface CreateTricountMemberDTO {
  displayName: string;
  email?: string | null;
}

export interface UpdateTricountMemberDTO {
  displayName?: string;
  email?: string | null;
  syncToDashboard?: boolean;
  emailNotifications?: boolean;
}

export interface TricountEntryInputDTO {
  kind: TricountEntryKind;
  label: string;
  amount: number;
  date: string;
  paidByMemberId: string;
  category?: Category;
  notes?: string | null;
  /** Equal split among these members; ignored when customShares is given */
  participantIds?: string[];
  /** Explicit amounts per member; must add up to amount */
  customShares?: TricountShareDTO[];
  /** SHARES or PERCENT split: weights per participant (percentages must add up to 100) */
  splitMode?: TricountSplitMode;
  weights?: TricountWeightDTO[];
}

/** Outcome of an invitation email: NOT_CONFIGURED when the server has no SMTP settings */
export type TricountInviteStatus = 'SENT' | 'NOT_CONFIGURED' | 'FAILED';

export interface TricountInviteResultDTO {
  status: TricountInviteStatus;
  email: string;
  /** Link to the group, to share by hand when the email could not be sent */
  link: string;
  /** Why the email provider refused, when status is FAILED */
  error?: string;
}

export interface TricountMemberCreatedDTO {
  id: string;
  invite: TricountInviteResultDTO | null;
}

export interface TricountGroupCreatedDTO {
  id: string;
  invites: TricountInviteResultDTO[];
}

/** One expense or reimbursement someone else added, for the in-app bell */
export interface TricountNotificationDTO {
  entryId: string;
  groupId: string;
  groupName: string;
  kind: TricountEntryKind;
  label: string;
  amount: number;
  authorName: string;
  /** TRANSFER: who paid and who received the money */
  payerName: string;
  transferToName: string | null;
  createdAt: string;
  /** Added after the viewer last opened that group */
  unread: boolean;
}

export interface TricountNotificationsDTO {
  unreadCount: number;
  /** Most recent first, unread and recently read */
  items: TricountNotificationDTO[];
}
