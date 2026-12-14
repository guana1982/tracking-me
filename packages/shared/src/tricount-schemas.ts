import { z } from 'zod';
import { categorySchema } from './schemas';
import { TRICOUNT_ENTRY_KINDS, TRICOUNT_SPLIT_MODES } from './tricount-types';

const nameSchema = z.string().trim().min(1, 'Inserisci un nome').max(60);
const emailSchema = z
  .string()
  .trim()
  .toLowerCase()
  .email('Email non valida')
  .max(200);
const optionalEmailSchema = z
  .union([emailSchema, z.literal(''), z.null()])
  .optional()
  .transform((value) => (value ? value : null));
const amountSchema = z
  .number()
  .finite()
  .positive("L'importo deve essere maggiore di zero")
  .max(1_000_000);

export const tricountIdSchema = z.string().trim().min(1).max(80);

export const createTricountGroupSchema = z.object({
  name: nameSchema,
  myName: nameSchema,
  members: z
    .array(z.object({ displayName: nameSchema, email: optionalEmailSchema }))
    .max(20)
    .optional(),
});

export const updateTricountGroupSchema = z.object({ name: nameSchema });

export const TRICOUNT_GROUP_NOTE_MAX_LENGTH = 2000;

/** Blank text clears the note */
export const updateTricountGroupNoteSchema = z.object({
  note: z
    .union([z.string(), z.null()])
    .transform((value) => value?.trim() || null)
    .pipe(
      z
        .string()
        .max(TRICOUNT_GROUP_NOTE_MAX_LENGTH, `La nota può avere al massimo ${TRICOUNT_GROUP_NOTE_MAX_LENGTH} caratteri`)
        .nullable()
    ),
});

export const createTricountMemberSchema = z.object({
  displayName: nameSchema,
  email: optionalEmailSchema,
});

export const updateTricountMemberSchema = z.object({
  displayName: nameSchema.optional(),
  email: z.union([emailSchema, z.literal(''), z.null()]).optional()
    .transform((value) => (value === undefined ? undefined : value || null)),
  syncToDashboard: z.boolean().optional(),
  emailNotifications: z.boolean().optional(),
});

export const tricountEntryInputSchema = z
  .object({
    kind: z.enum(TRICOUNT_ENTRY_KINDS).default('EXPENSE'),
    label: z.string().trim().min(1, 'Inserisci una descrizione').max(120),
    amount: amountSchema,
    date: z.string().date(),
    paidByMemberId: tricountIdSchema,
    category: categorySchema.optional(),
    notes: z.string().trim().max(500).nullable().optional(),
    participantIds: z.array(tricountIdSchema).min(1).max(50).optional(),
    customShares: z
      .array(z.object({ memberId: tricountIdSchema, amount: z.number().finite().min(0).max(1_000_000) }))
      .min(1)
      .max(50)
      .optional(),
    splitMode: z.enum(TRICOUNT_SPLIT_MODES).optional(),
    weights: z
      .array(z.object({ memberId: tricountIdSchema, weight: z.number().finite().min(0).max(1_000_000) }))
      .min(1)
      .max(50)
      .optional(),
  })
  .refine((data) => data.participantIds || data.customShares || data.weights, {
    path: ['participantIds'],
    message: 'Scegli almeno un partecipante',
  })
  .refine((data) => !data.weights || data.splitMode === 'SHARES' || data.splitMode === 'PERCENT', {
    path: ['splitMode'],
    message: 'Indica se dividere per quote o per percentuali',
  });

/** Without groupId every group is marked as read */
export const markTricountNotificationsSeenSchema = z.object({
  groupId: tricountIdSchema.optional(),
});
