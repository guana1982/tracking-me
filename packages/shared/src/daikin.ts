import { z } from 'zod';

// =============================================================================
// Daikin air conditioners, through Daikin's Onecta cloud API
// =============================================================================
//
// The owner signs in with their Onecta account once (OAuth). The server then reads
// every unit with one call every DAIKIN_POLL_MINUTES and sends the commands. Daikin
// allows individual developers DAIKIN_DAILY_LIMIT calls a day, reads and commands
// together, so the state is never live: the page says how old it is.

export const DAIKIN_MODES = ['auto', 'cooling', 'heating', 'dry', 'fanOnly'] as const;
export type DaikinMode = (typeof DAIKIN_MODES)[number];

export const DAIKIN_POLL_MINUTES = 15;
export const DAIKIN_DAILY_LIMIT = 200;
/** "Aggiorna ora" waits at least this long after the last read */
export const DAIKIN_MANUAL_REFRESH_MINUTES = 2;
/** Scheduled reads stop when fewer calls than this are left, to keep some for commands */
export const DAIKIN_RESERVED_CALLS = 15;
/** Choices for "email me when a unit has been on for N hours"; null = no email */
export const DAIKIN_LEFT_ON_CHOICES = [2, 4, 6, 8, 12] as const;
export const DAIKIN_DEFAULT_LEFT_ON_HOURS = 6;

export interface DaikinSetpointDTO {
  value: number;
  min: number;
  max: number;
  step: number;
}

export interface DaikinEnergyDTO {
  /** kWh, heating + cooling together */
  todayKwh: number;
  yesterdayKwh: number;
  monthKwh: number;
}

export interface DaikinUnitDTO {
  id: string;
  name: string;
  /** Indoor unit model, e.g. "FTXF35E" */
  model: string | null;
  /** The unit's Wi-Fi adapter is connected to Daikin */
  online: boolean;
  power: 'on' | 'off';
  mode: DaikinMode | null;
  /** Modes this unit accepts */
  modes: DaikinMode[];
  roomTemperature: number | null;
  outdoorTemperature: number | null;
  roomHumidity: number | null;
  /** Target of the current mode; null in modes without one (dry, fan) */
  setpoint: DaikinSetpointDTO | null;
  /** Whether each command is allowed on this unit */
  canPower: boolean;
  canMode: boolean;
  inError: boolean;
  errorCode: string | null;
  /** Since when it has been on, as seen by the reads; null when off */
  onSince: string | null;
  /** null when the unit reports no consumption */
  energy: DaikinEnergyDTO | null;
}

export interface DaikinStateDTO {
  /** OWNER, or GUEST looking at a house shared with them */
  role: 'OWNER' | 'GUEST';
  /** May switch units and refresh (a guest only when the owner allowed it) */
  canControl: boolean;
  /** The server has DAIKIN_CLIENT_ID and DAIKIN_CLIENT_SECRET */
  configured: boolean;
  /** Address to register as redirect URI in the Daikin developer portal */
  redirectUri: string;
  connected: boolean;
  /** Daikin refused the saved login: the owner has to connect again */
  needsReconnect: boolean;
  units: DaikinUnitDTO[];
  lastReadAt: string | null;
  nextReadAt: string | null;
  /** Why the last read or command failed, in Italian; null when it went fine */
  lastError: string | null;
  /** From Daikin's rate-limit headers on the last call */
  callsLeftToday: number | null;
  dailyLimit: number;
  /** Daikin said "too many calls" and asked to wait until then */
  blockedUntil: string | null;
  canRefreshAt: string | null;
  leftOnAlertHours: number | null;
  ownerEmail: string;
  emailConfigured: boolean;
}

export const updateDaikinUnitSchema = z
  .object({
    power: z.enum(['on', 'off']),
    mode: z.enum(DAIKIN_MODES),
    temperature: z.number().min(5).max(40),
  })
  .partial()
  .refine((v) => v.power !== undefined || v.mode !== undefined || v.temperature !== undefined, {
    message: 'Nothing to change',
  });
export type UpdateDaikinUnitDTO = z.infer<typeof updateDaikinUnitSchema>;

export const updateDaikinSettingsSchema = z.object({
  leftOnAlertHours: z
    .number()
    .int()
    .refine((v) => (DAIKIN_LEFT_ON_CHOICES as readonly number[]).includes(v))
    .nullable(),
});
export type UpdateDaikinSettingsDTO = z.infer<typeof updateDaikinSettingsSchema>;

export interface DaikinConnectDTO {
  /** Daikin's sign-in page; the browser goes there and comes back to /casa */
  url: string;
}
