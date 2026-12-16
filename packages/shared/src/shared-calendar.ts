import { z } from 'zod';
import type { TricountInviteResultDTO } from './tricount-types';

// =============================================================================
// Shared calendar - month calendar shared with Google accounts invited by email
// =============================================================================

/** Chip colours an event can take in the month grid */
export const SHARED_CALENDAR_COLORS = ['blue', 'emerald', 'amber', 'rose', 'violet', 'slate'] as const;
export type SharedCalendarColor = (typeof SHARED_CALENDAR_COLORS)[number];

/** Longest event span, so one typo in a year does not paint months of chips */
export const SHARED_CALENDAR_MAX_EVENT_DAYS = 62;
export const SHARED_CALENDAR_NOTES_MAX_LENGTH = 1000;

export interface SharedCalendarMemberDTO {
  id: string;
  displayName: string;
  /** Google account email that may open the calendar */
  email: string | null;
  isOwner: boolean;
  /** True once someone has logged in with that email */
  hasJoined: boolean;
  isMe: boolean;
  /** When on, this member gets an email when someone else adds an event */
  emailNotifications: boolean;
}

export interface SharedCalendarEventDTO {
  id: string;
  calendarId: string;
  title: string;
  /** First day, yyyy-MM-dd */
  date: string;
  /** Last day (inclusive) of a multi-day event, null for a one-day event */
  endDate: string | null;
  /** HH:mm, null for an all-day event */
  startTime: string | null;
  endTime: string | null;
  color: SharedCalendarColor;
  notes: string | null;
  /** Who added it, as they appear in the calendar */
  createdByName: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface SharedCalendarSummaryDTO {
  id: string;
  name: string;
  memberCount: number;
  isOwner: boolean;
  /** Events from today on */
  upcomingCount: number;
}

export interface SharedCalendarDTO {
  id: string;
  name: string;
  members: SharedCalendarMemberDTO[];
  myMemberId: string;
  isOwner: boolean;
}

export interface CreateSharedCalendarDTO {
  name: string;
  /** How the creator appears in the calendar */
  myName: string;
  members?: { displayName: string; email: string }[];
}

export interface CreateSharedCalendarMemberDTO {
  displayName: string;
  email: string;
}

export interface UpdateSharedCalendarMemberDTO {
  displayName?: string;
  emailNotifications?: boolean;
}

export interface SharedCalendarEventInputDTO {
  title: string;
  date: string;
  endDate?: string | null;
  startTime?: string | null;
  endTime?: string | null;
  color?: SharedCalendarColor;
  notes?: string | null;
}

/** Same outcome as a Tricount invitation: sent, not configured or failed, with a link to share by hand */
export type SharedCalendarInviteResultDTO = TricountInviteResultDTO;

export interface SharedCalendarCreatedDTO {
  id: string;
  invites: SharedCalendarInviteResultDTO[];
}

export interface SharedCalendarMemberCreatedDTO {
  id: string;
  invite: SharedCalendarInviteResultDTO;
}

/** Personal subscription link: phone calendars read the events from it and refresh on their own */
export interface SharedCalendarFeedDTO {
  /** https://…/ical/calendario/<token>.ics */
  url: string;
  /** Same feed as webcal://, which opens the subscribe dialog on iPhone and Mac */
  webcalUrl: string;
  /** Opens Google Calendar on the web with "add this calendar" */
  googleUrl: string;
}

/** An invitation to a calendar, or an event someone else added, for the in-app bell */
export interface SharedCalendarNotificationDTO {
  /** Event id, or member id for an invitation */
  id: string;
  kind: 'INVITE' | 'EVENT';
  calendarId: string;
  calendarName: string;
  authorName: string;
  /** EVENT only */
  title: string | null;
  date: string | null;
  startTime: string | null;
  createdAt: string;
  unread: boolean;
}

export interface SharedCalendarNotificationsDTO {
  unreadCount: number;
  items: SharedCalendarNotificationDTO[];
}

// -----------------------------------------------------------------------------
// Schemas
// -----------------------------------------------------------------------------

const nameSchema = z.string().trim().min(1, 'Inserisci un nome').max(60);
const emailSchema = z.string().trim().toLowerCase().email('Email non valida').max(200);
const dateSchema = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Data non valida');
const timeSchema = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'Ora non valida');
const blankToNull = <T extends z.ZodTypeAny>(schema: T) =>
  z
    .union([schema, z.literal(''), z.null()])
    .optional()
    .transform((value) => (value ? (value as z.infer<T>) : null));

export const sharedCalendarIdSchema = z.string().trim().min(1).max(80);

export const createSharedCalendarSchema = z.object({
  name: nameSchema,
  myName: nameSchema,
  members: z
    .array(z.object({ displayName: nameSchema, email: emailSchema }))
    .max(20)
    .optional(),
});

export const renameSharedCalendarSchema = z.object({ name: nameSchema });

export const createSharedCalendarMemberSchema = z.object({
  displayName: nameSchema,
  email: emailSchema,
});

export const updateSharedCalendarMemberSchema = z.object({
  displayName: nameSchema.optional(),
  emailNotifications: z.boolean().optional(),
});

const daysBetween = (from: string, to: string) =>
  Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86_400_000);

export const sharedCalendarEventInputSchema = z
  .object({
    title: z.string().trim().min(1, 'Inserisci un titolo').max(120),
    date: dateSchema,
    endDate: blankToNull(dateSchema),
    startTime: blankToNull(timeSchema),
    endTime: blankToNull(timeSchema),
    color: z.enum(SHARED_CALENDAR_COLORS).default('blue'),
    notes: z
      .union([z.string(), z.null()])
      .optional()
      .transform((value) => value?.trim() || null)
      .pipe(z.string().max(SHARED_CALENDAR_NOTES_MAX_LENGTH).nullable()),
  })
  .transform((event) => ({
    ...event,
    // A last day equal to the first is a one-day event
    endDate: event.endDate && event.endDate !== event.date ? event.endDate : null,
    endTime: event.startTime ? event.endTime : null,
  }))
  .superRefine((event, ctx) => {
    if (event.endDate) {
      const span = daysBetween(event.date, event.endDate);
      if (span < 0) {
        ctx.addIssue({ code: 'custom', path: ['endDate'], message: "La fine non può essere prima dell'inizio" });
      } else if (span >= SHARED_CALENDAR_MAX_EVENT_DAYS) {
        ctx.addIssue({
          code: 'custom',
          path: ['endDate'],
          message: `Un evento può durare al massimo ${SHARED_CALENDAR_MAX_EVENT_DAYS} giorni`,
        });
      }
    }
    if (!event.endDate && event.startTime && event.endTime && event.endTime < event.startTime) {
      ctx.addIssue({ code: 'custom', path: ['endTime'], message: "L'ora di fine è prima di quella di inizio" });
    }
  });

export const sharedCalendarRangeSchema = z
  .object({ from: dateSchema, to: dateSchema })
  .refine((range) => range.from <= range.to && daysBetween(range.from, range.to) <= 100, {
    message: 'Intervallo non valido',
  });

export const markSharedCalendarNotificationsSeenSchema = z.object({
  calendarId: sharedCalendarIdSchema.optional(),
});
