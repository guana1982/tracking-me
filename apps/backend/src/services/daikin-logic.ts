import {
  DAIKIN_MODES,
  type DaikinEnergyDTO,
  type DaikinMode,
  type DaikinSetpointDTO,
  type DaikinUnitDTO,
  type UpdateDaikinUnitDTO,
} from '@budget/shared';

// Pure helpers over the JSON that Daikin's Onecta API returns for GET /v1/gateway-devices.
// Each device has "management points"; the air conditioner itself is the climateControl
// one, the Wi-Fi adapter is "gateway", the indoor unit carries the model code. Every
// value is wrapped as { value, settable, values?, minValue?, maxValue?, stepValue? }.

export interface DaikinValue<T = unknown> {
  value?: T;
  settable?: boolean;
  values?: string[];
  minValue?: number;
  maxValue?: number;
  stepValue?: number;
}

export interface DaikinManagementPoint {
  embeddedId: string;
  managementPointType: string;
  [characteristic: string]: unknown;
}

export interface DaikinRawDevice {
  id: string;
  deviceModel?: string;
  isCloudConnectionUp?: DaikinValue<boolean>;
  managementPoints: DaikinManagementPoint[];
}

export interface DaikinPatch {
  embeddedId: string;
  characteristic: string;
  body: { value: unknown; path?: string };
}

const isMode = (v: unknown): v is DaikinMode => (DAIKIN_MODES as readonly unknown[]).includes(v);
const num = (v: unknown): number | null => (typeof v === 'number' && Number.isFinite(v) ? v : null);
const field = <T>(mp: DaikinManagementPoint | undefined, key: string) => mp?.[key] as DaikinValue<T> | undefined;

export function climatePoint(device: DaikinRawDevice): DaikinManagementPoint | undefined {
  return device.managementPoints?.find((mp) => mp.managementPointType === 'climateControl');
}

/** Only devices with a climateControl point are air conditioners we can show */
export function isAirConditioner(device: unknown): device is DaikinRawDevice {
  const d = device as DaikinRawDevice;
  return typeof d?.id === 'string' && Array.isArray(d.managementPoints) && climatePoint(d) !== undefined;
}

type SetpointsByMode = Record<string, { setpoints?: { roomTemperature?: DaikinValue<number> } }>;

function roomSetpoint(cc: DaikinManagementPoint, mode: string | null): DaikinValue<number> | undefined {
  if (!mode) return undefined;
  const modes = field<{ operationModes?: SetpointsByMode }>(cc, 'temperatureControl')?.value?.operationModes;
  return modes?.[mode]?.setpoints?.roomTemperature;
}

function toSetpoint(sp: DaikinValue<number> | undefined): DaikinSetpointDTO | null {
  const value = num(sp?.value);
  if (value === null) return null;
  return { value, min: num(sp?.minValue) ?? 16, max: num(sp?.maxValue) ?? 32, step: num(sp?.stepValue) ?? 0.5 };
}

/** Puts a requested temperature on the unit's own grid, inside its range */
export function roundToSetpoint(value: number, sp: DaikinSetpointDTO): number {
  const clamped = Math.min(sp.max, Math.max(sp.min, value));
  const steps = Math.round((clamped - sp.min) / sp.step);
  return Math.round((sp.min + steps * sp.step) * 100) / 100;
}

const sumSlice = (values: unknown, from: number, to: number): number | null => {
  if (!Array.isArray(values)) return null;
  const slice = values.slice(from, to).map(num).filter((v): v is number => v !== null);
  return slice.length ? slice.reduce((a, b) => a + b, 0) : null;
};

/**
 * consumptionData.electrical.{heating,cooling} has:
 * d: 24 two-hour blocks, yesterday's 12 then today's 12;
 * m: 24 months, last year's 12 then this year's 12.
 */
export function energyOf(cc: DaikinManagementPoint, monthIndex: number): DaikinEnergyDTO | null {
  type Series = { d?: unknown; m?: unknown };
  const electrical = field<{ electrical?: Record<string, Series | string> }>(cc, 'consumptionData')?.value?.electrical;
  if (!electrical) return null;
  const series = Object.values(electrical).filter((s): s is Series => typeof s === 'object' && s !== null);
  if (!series.length) return null;
  const total = (pick: (s: Series) => number | null) => {
    const parts = series.map(pick).filter((v): v is number => v !== null);
    return parts.length ? Math.round(parts.reduce((a, b) => a + b, 0) * 10) / 10 : null;
  };
  const today = total((s) => sumSlice(s.d, 12, 24));
  const yesterday = total((s) => sumSlice(s.d, 0, 12));
  const month = total((s) => sumSlice(s.m, 12 + monthIndex, 13 + monthIndex));
  if (today === null && yesterday === null && month === null) return null;
  return { todayKwh: today ?? 0, yesterdayKwh: yesterday ?? 0, monthKwh: month ?? 0 };
}

/** 0-11 for the month in Italy, where the units are */
export function romeMonthIndex(now: Date): number {
  return Number(new Intl.DateTimeFormat('en-US', { timeZone: 'Europe/Rome', month: 'numeric' }).format(now)) - 1;
}

export function unitName(device: DaikinRawDevice): string {
  const name = field<string>(climatePoint(device), 'name')?.value;
  return typeof name === 'string' && name.trim() ? name.trim() : 'Condizionatore';
}

export function unitPower(device: DaikinRawDevice): 'on' | 'off' {
  return field<string>(climatePoint(device), 'onOffMode')?.value === 'on' ? 'on' : 'off';
}

export function isUnitOnline(device: DaikinRawDevice): boolean {
  return device.isCloudConnectionUp?.value !== false;
}

export function toUnitDTO(
  id: string,
  device: DaikinRawDevice,
  extra: { onSince: Date | null; now: Date }
): DaikinUnitDTO {
  const cc = climatePoint(device)!;
  const modeField = field<string>(cc, 'operationMode');
  const mode = isMode(modeField?.value) ? modeField.value : null;
  const sensors = field<Record<string, DaikinValue<number>>>(cc, 'sensoryData')?.value ?? {};
  const indoor = device.managementPoints.find((mp) => mp.managementPointType === 'indoorUnit');
  const model = field<string>(indoor, 'modelInfo')?.value;
  const errorCode = field<string>(cc, 'errorCode')?.value;
  const power = unitPower(device);
  return {
    id,
    name: unitName(device),
    model: typeof model === 'string' && model ? model : null,
    online: isUnitOnline(device),
    power,
    mode,
    modes: (modeField?.values ?? []).filter(isMode),
    roomTemperature: num(sensors.roomTemperature?.value),
    outdoorTemperature: num(sensors.outdoorTemperature?.value),
    roomHumidity: num(sensors.roomHumidity?.value),
    setpoint: toSetpoint(roomSetpoint(cc, mode)),
    canPower: field(cc, 'onOffMode')?.settable === true,
    canMode: modeField?.settable === true,
    inError: field<boolean>(cc, 'isInErrorState')?.value === true,
    errorCode: typeof errorCode === 'string' && errorCode && errorCode !== '-' ? errorCode : null,
    onSince: power === 'on' && extra.onSince ? extra.onSince.toISOString() : null,
    energy: energyOf(cc, romeMonthIndex(extra.now)),
  };
}

/**
 * The PATCH calls for a change, in the order Daikin accepts them: mode, then the
 * target of that mode, then on/off (some units refuse a target once they are off).
 * Throws a message in Italian when the unit does not allow it.
 */
export function buildPatches(device: DaikinRawDevice, change: UpdateDaikinUnitDTO): DaikinPatch[] {
  const cc = climatePoint(device);
  if (!cc) throw new Error('Questo dispositivo non è un condizionatore');
  const patches: DaikinPatch[] = [];
  const modeField = field<string>(cc, 'operationMode');
  const currentMode = isMode(modeField?.value) ? modeField.value : null;

  if (change.mode !== undefined && change.mode !== currentMode) {
    if (!modeField?.settable || !(modeField.values ?? []).includes(change.mode)) {
      throw new Error('Questo condizionatore non ha questa modalità');
    }
    patches.push({ embeddedId: cc.embeddedId, characteristic: 'operationMode', body: { value: change.mode } });
  }

  if (change.temperature !== undefined) {
    const mode = change.mode ?? currentMode;
    const raw = roomSetpoint(cc, mode);
    const sp = toSetpoint(raw);
    if (!mode || !sp || raw?.settable === false) {
      throw new Error('In questa modalità la temperatura non si può impostare');
    }
    const value = roundToSetpoint(change.temperature, sp);
    if (value !== sp.value || patches.length) {
      patches.push({
        embeddedId: cc.embeddedId,
        characteristic: 'temperatureControl',
        body: { value, path: `/operationModes/${mode}/setpoints/roomTemperature` },
      });
    }
  }

  if (change.power !== undefined && change.power !== unitPower(device)) {
    if (field(cc, 'onOffMode')?.settable !== true) throw new Error('Questo condizionatore non si può accendere da qui');
    patches.push({ embeddedId: cc.embeddedId, characteristic: 'onOffMode', body: { value: change.power } });
  }
  return patches;
}

/** The device as it will be once Daikin applies a patch, so the page shows it before the next read */
export function applyPatch(device: DaikinRawDevice, patch: DaikinPatch): DaikinRawDevice {
  const copy = structuredClone(device);
  const mp = copy.managementPoints.find((p) => p.embeddedId === patch.embeddedId);
  const target = mp?.[patch.characteristic] as DaikinValue | undefined;
  if (!target) return copy;
  if (!patch.body.path) {
    target.value = patch.body.value;
    return copy;
  }
  const keys = patch.body.path.split('/').filter(Boolean);
  let node = target.value as Record<string, unknown> | undefined;
  for (const key of keys.slice(0, -1)) node = node?.[key] as Record<string, unknown> | undefined;
  const leaf = node?.[keys[keys.length - 1]] as DaikinValue | undefined;
  if (leaf && typeof leaf === 'object') leaf.value = patch.body.value;
  return copy;
}

export interface LeftOnState {
  onSince: Date | null;
  alertSentAt: Date | null;
}

/** Tracks one on-period per unit; switching off starts over */
export function nextLeftOnState(prev: LeftOnState, power: 'on' | 'off', now: Date): LeftOnState {
  if (power === 'off') return { onSince: null, alertSentAt: null };
  return { onSince: prev.onSince ?? now, alertSentAt: prev.alertSentAt };
}

export function shouldSendLeftOnAlert(state: LeftOnState, hours: number | null, online: boolean, now: Date): boolean {
  if (!hours || !online || !state.onSince || state.alertSentAt) return false;
  return now.getTime() - state.onSince.getTime() >= hours * 3_600_000;
}

const MODE_LABELS: Record<DaikinMode, string> = {
  auto: 'Automatico',
  cooling: 'Raffreddamento',
  heating: 'Riscaldamento',
  dry: 'Deumidificazione',
  fanOnly: 'Ventilazione',
};
export const modeLabel = (mode: DaikinMode | null) => (mode ? MODE_LABELS[mode] : 'modalità sconosciuta');
