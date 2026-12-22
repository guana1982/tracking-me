import { z } from 'zod';

// =============================================================================
// Home monitor - power and internet at home, from two Shelly plugs that ping us
// =============================================================================
//
// POWER plug: in a wall socket on the fridge's circuit, nothing plugged into it.
// INTERNET plug: on the UPS together with the router, so it keeps pinging when
// the mains go. Plug POWER silent + plug INTERNET alive = power cut; both silent
// = the line is down and the power is unknown until it returns.

export const HOME_DEVICE_ROLES = ['POWER', 'INTERNET'] as const;
export type HomeDeviceRole = (typeof HOME_DEVICE_ROLES)[number];

export const HOME_OUTAGE_KINDS = ['POWER', 'INTERNET'] as const;
export type HomeOutageKind = (typeof HOME_OUTAGE_KINDS)[number];

export type HomePowerState = 'ON' | 'OFF' | 'UNKNOWN';
export type HomeInternetState = 'ONLINE' | 'OFFLINE' | 'UNKNOWN';

/** How often the Shelly script pings, in seconds */
export const HOME_PING_INTERVAL_SECONDS = 60;
/**
 * Choices for "a plug is silent after N minutes". Not below 3: the plugs ping out of
 * phase, and a shorter window could read a dropped line as a power cut.
 */
export const HOME_OFFLINE_AFTER_CHOICES = [3, 5, 10, 15] as const;
export const HOME_DEFAULT_OFFLINE_AFTER_MINUTES = 3;
/** A closed fridge keeps food cold for about 4 hours without power */
export const HOME_FRIDGE_SAFE_HOURS = 4;
export const HOME_OUTAGE_NOTE_MAX_LENGTH = 500;
export const HOME_MAX_CONTACTS = 10;

export interface HomeDeviceDTO {
  role: HomeDeviceRole;
  /** Address the plug's script calls; secret, anyone with it can ping */
  pingUrl: string;
  /** Script to paste into the Shelly app */
  script: string;
  lastSeenAt: string | null;
  /** Pinged within the silence window */
  online: boolean;
}

export interface HomeContactDTO {
  id: string;
  name: string;
  /** At least one of email (gets the alerts) and phone (a call button during a power cut) */
  email: string | null;
  phone: string | null;
  notifyPower: boolean;
  notifyInternet: boolean;
  /** Can open the page signed in with Google using `email` (read-only) */
  pageAccess: boolean;
  /** With pageAccess: may also command the air conditioners */
  canControlAc: boolean;
  /** Last page invitation email, ISO */
  invitedAt: string | null;
}

/** Who is looking at the page */
export type HomeViewerRole = 'OWNER' | 'GUEST';

export interface HomeInviteResultDTO {
  status: 'SENT' | 'NOT_CONFIGURED' | 'FAILED';
  email: string;
  /** Page address to send by hand when the email did not go out */
  link: string;
  error?: string;
}

/** Answer to adding or changing a contact: the invite, when page access was just given */
export interface HomeContactSavedDTO {
  id: string;
  invite: HomeInviteResultDTO | null;
}

/** A house the viewer can open: their own and the ones shared with them */
export interface HomeSummaryDTO {
  id: string;
  name: string;
  role: HomeViewerRole;
  /** Who shares it; null for one's own */
  ownerName: string | null;
  /** Plugs have pinged or air conditioners are connected */
  inUse: boolean;
  power: HomePowerState;
  internet: HomeInternetState;
}

export interface HomeOutageDTO {
  id: string;
  kind: HomeOutageKind;
  startedAt: string;
  /** null while still going on */
  endedAt: string | null;
  durationMinutes: number;
  note: string | null;
  /** Whether a "down" email went out for it */
  alerted: boolean;
}

export interface HomeMonitorDTO {
  id: string;
  role: HomeViewerRole;
  /** Owner's display name, for the "shared by" line a guest sees */
  ownerName: string;
  /** The guest may command the air conditioners (always true for the owner) */
  canControlAc: boolean;
  name: string;
  power: HomePowerState;
  internet: HomeInternetState;
  /** Since when the current power/internet state holds, when known */
  powerSince: string | null;
  internetSince: string | null;
  offlineAfterMinutes: number;
  alertsPaused: boolean;
  /** The owner's own emails */
  notifyPower: boolean;
  notifyInternet: boolean;
  ownerEmail: string;
  /** Empty for a guest: the ping addresses are secrets */
  devices: HomeDeviceDTO[];
  /** For a guest only name and phone, to call someone */
  contacts: HomeContactDTO[];
  /** Outages still going on, newest first */
  openOutages: HomeOutageDTO[];
  /** First ping ever received: before it the history knows nothing */
  monitoringSince: string | null;
  /** True once both plugs have pinged at least once */
  isSetUp: boolean;
  /** False when the server cannot send email (no Brevo/SMTP settings) */
  emailConfigured: boolean;
}

export interface HomeOutageStatsDTO {
  count: number;
  totalMinutes: number;
  longestMinutes: number;
}

export interface HomeOutageHistoryDTO {
  outages: HomeOutageDTO[];
  /** Over the requested window */
  power: HomeOutageStatsDTO;
  internet: HomeOutageStatsDTO;
  /** Window start, ISO */
  from: string;
}

export interface HomeTestEmailResultDTO {
  status: 'SENT' | 'NOT_CONFIGURED' | 'FAILED';
  to: string;
  error?: string;
}

export const updateHomeMonitorSchema = z
  .object({
    name: z.string().trim().min(1).max(60),
    offlineAfterMinutes: z.number().int().refine((v) => (HOME_OFFLINE_AFTER_CHOICES as readonly number[]).includes(v)),
    alertsPaused: z.boolean(),
    notifyPower: z.boolean(),
    notifyInternet: z.boolean(),
  })
  .partial();
export type UpdateHomeMonitorDTO = z.infer<typeof updateHomeMonitorSchema>;

const contactName = z.string().trim().min(1).max(60);
const contactEmail = z.string().trim().toLowerCase().email().max(200).nullable();
const contactPhone = z
  .string()
  .trim()
  .regex(/^\+?[\d\s().-]{5,25}$/)
  .nullable();

export const homeContactInputSchema = z
  .object({
    name: contactName,
    email: contactEmail.default(null),
    phone: contactPhone.default(null),
    notifyPower: z.boolean().default(true),
    notifyInternet: z.boolean().default(false),
    pageAccess: z.boolean().default(false),
    canControlAc: z.boolean().default(false),
  })
  .refine((c) => c.email || c.phone, { message: 'Email or phone required' })
  .refine((c) => c.email || !c.pageAccess, { message: 'Page access needs an email' });
export type HomeContactInputDTO = z.input<typeof homeContactInputSchema>;

/** Spelled out: .partial() keeps the defaults, so a rename would reset the toggles */
export const updateHomeContactSchema = z.object({
  name: contactName.optional(),
  email: contactEmail.optional(),
  phone: contactPhone.optional(),
  notifyPower: z.boolean().optional(),
  notifyInternet: z.boolean().optional(),
  pageAccess: z.boolean().optional(),
  canControlAc: z.boolean().optional(),
});
export type UpdateHomeContactDTO = z.input<typeof updateHomeContactSchema>;

export const updateHomeOutageSchema = z.object({
  note: z
    .string()
    .trim()
    .max(HOME_OUTAGE_NOTE_MAX_LENGTH)
    .nullable()
    .transform((v) => (v ? v : null)),
});
export type UpdateHomeOutageDTO = z.input<typeof updateHomeOutageSchema>;

export const homeOutageHistoryQuerySchema = z.object({
  days: z.coerce.number().int().min(1).max(366).default(30),
});

/** Without contactId the test goes to the owner */
export const homeTestEmailSchema = z.object({ contactId: z.string().min(1).max(40).optional() });
export type HomeTestEmailDTO = z.infer<typeof homeTestEmailSchema>;

/** Which house a request is about; without it, the viewer's own */
export const homeViewQuerySchema = z.object({ home: z.string().min(1).max(40).optional() });
