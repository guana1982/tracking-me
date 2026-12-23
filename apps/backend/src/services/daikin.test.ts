import { describe, expect, it } from 'vitest';
import { updateDaikinSettingsSchema, updateDaikinUnitSchema } from '@budget/shared';
import { openSecret, sealSecret, signValue, verifySignedValue } from '../lib/secret-box.js';
import {
  applyPatch,
  buildPatches,
  type DaikinRawDevice,
  energyOf,
  isAirConditioner,
  nextLeftOnState,
  roundToSetpoint,
  shouldSendLeftOnAlert,
  toUnitDTO,
} from './daikin-logic.js';
import { buildLeftOnEmail } from './daikin-mail.js';

process.env.JWT_SECRET ??= 'test-secret';

const twelve = (v: number | null) => Array.from({ length: 12 }, () => v);

/** Shaped like a wall unit from GET /v1/gateway-devices (Onecta, deviceModel dx4) */
function wallUnit(overrides: { power?: 'on' | 'off'; mode?: string; online?: boolean } = {}): DaikinRawDevice {
  return {
    id: 'dev-1',
    deviceModel: 'dx4',
    isCloudConnectionUp: { settable: false, value: overrides.online ?? true },
    managementPoints: [
      {
        embeddedId: 'gateway',
        managementPointType: 'gateway',
        modelInfo: { settable: false, value: 'BRP069C4x' },
      },
      {
        embeddedId: 'climateControl',
        managementPointType: 'climateControl',
        name: { settable: false, value: 'Camera' },
        onOffMode: { settable: true, values: ['on', 'off'], value: overrides.power ?? 'off' },
        operationMode: {
          settable: true,
          values: ['fanOnly', 'heating', 'cooling', 'auto', 'dry'],
          value: overrides.mode ?? 'cooling',
        },
        isInErrorState: { settable: false, value: false },
        errorCode: { settable: false, value: '-' },
        sensoryData: {
          settable: false,
          value: {
            roomTemperature: { settable: false, unit: '°C', value: 26.4 },
            outdoorTemperature: { settable: false, unit: '°C', value: 31 },
          },
        },
        temperatureControl: {
          settable: true,
          value: {
            operationModes: {
              heating: { setpoints: { roomTemperature: { settable: true, value: 22, stepValue: 0.5, minValue: 10, maxValue: 31 } } },
              cooling: { setpoints: { roomTemperature: { settable: true, value: 25, stepValue: 0.5, minValue: 18, maxValue: 33 } } },
              auto: { setpoints: { roomTemperature: { settable: true, value: 23, stepValue: 0.5, minValue: 18, maxValue: 30 } } },
            },
          },
        },
        consumptionData: {
          settable: false,
          value: {
            electrical: {
              unit: 'kWh',
              heating: { d: [...twelve(0), ...twelve(null)], m: [...twelve(0), ...twelve(0)] },
              cooling: {
                d: [...twelve(0.1), 0.2, 0.3, ...Array.from({ length: 10 }, () => null)],
                m: [...twelve(1), 5, 4, 3, 2, 1, 6, 30.5, ...Array.from({ length: 5 }, () => 0)],
              },
            },
          },
        },
      },
      {
        embeddedId: 'indoorUnit',
        managementPointType: 'indoorUnit',
        modelInfo: { settable: false, value: 'FTXF35E' },
      },
    ],
  };
}

const NOW = new Date('2026-07-20T12:00:00Z');

describe('Daikin unit DTO', () => {
  it('reads name, model, state, temperatures, target and energy', () => {
    const dto = toUnitDTO('u1', wallUnit({ power: 'on' }), { onSince: new Date('2026-07-20T09:00:00Z'), now: NOW });
    expect(dto).toMatchObject({
      name: 'Camera',
      model: 'FTXF35E',
      online: true,
      power: 'on',
      mode: 'cooling',
      roomTemperature: 26.4,
      outdoorTemperature: 31,
      roomHumidity: null,
      setpoint: { value: 25, min: 18, max: 33, step: 0.5 },
      canPower: true,
      canMode: true,
      inError: false,
      errorCode: null,
      onSince: '2026-07-20T09:00:00.000Z',
    });
    // July = month index 6 -> this year's slot 12 + 6
    expect(dto.energy).toEqual({ todayKwh: 0.5, yesterdayKwh: 1.2, monthKwh: 30.5 });
  });

  it('has no target in modes without one and no on-time when off', () => {
    const dto = toUnitDTO('u1', wallUnit({ mode: 'dry' }), { onSince: NOW, now: NOW });
    expect(dto.setpoint).toBeNull();
    expect(dto.onSince).toBeNull();
  });

  it('skips devices without a climate point and units without consumption', () => {
    expect(isAirConditioner({ id: 'x', managementPoints: [{ embeddedId: 'gateway', managementPointType: 'gateway' }] })).toBe(false);
    expect(isAirConditioner(wallUnit())).toBe(true);
    const cc = wallUnit().managementPoints[1];
    expect(energyOf({ ...cc, consumptionData: undefined }, 0)).toBeNull();
  });
});

describe('Daikin commands', () => {
  it('rounds a temperature to the unit grid and range', () => {
    const sp = { value: 25, min: 18, max: 33, step: 0.5 };
    expect(roundToSetpoint(22.3, sp)).toBe(22.5);
    expect(roundToSetpoint(10, sp)).toBe(18);
    expect(roundToSetpoint(40, sp)).toBe(33);
  });

  it('orders mode, then target of the new mode, then power', () => {
    const patches = buildPatches(wallUnit(), { power: 'on', mode: 'heating', temperature: 21 });
    expect(patches).toEqual([
      { embeddedId: 'climateControl', characteristic: 'operationMode', body: { value: 'heating' } },
      {
        embeddedId: 'climateControl',
        characteristic: 'temperatureControl',
        body: { value: 21, path: '/operationModes/heating/setpoints/roomTemperature' },
      },
      { embeddedId: 'climateControl', characteristic: 'onOffMode', body: { value: 'on' } },
    ]);
  });

  it('sends nothing that is already so, to save calls', () => {
    expect(buildPatches(wallUnit({ power: 'on' }), { power: 'on', mode: 'cooling', temperature: 25 })).toEqual([]);
  });

  it('refuses a target in dry mode and an unknown mode', () => {
    expect(() => buildPatches(wallUnit({ mode: 'dry' }), { temperature: 22 })).toThrow(/temperatura/);
    const noAuto = wallUnit();
    (noAuto.managementPoints[1].operationMode as { values: string[] }).values = ['cooling'];
    expect(() => buildPatches(noAuto, { mode: 'auto' })).toThrow(/modalità/);
  });

  it('applies a patch to the stored device, nested path included', () => {
    let device = wallUnit();
    for (const patch of buildPatches(device, { power: 'on', temperature: 23 })) device = applyPatch(device, patch);
    const dto = toUnitDTO('u1', device, { onSince: null, now: NOW });
    expect(dto.power).toBe('on');
    expect(dto.setpoint?.value).toBe(23);
    // the original is untouched
    expect(toUnitDTO('u1', wallUnit(), { onSince: null, now: NOW }).setpoint?.value).toBe(25);
  });

  it('validates request bodies', () => {
    expect(() => updateDaikinUnitSchema.parse({})).toThrow();
    expect(updateDaikinUnitSchema.parse({ temperature: 21.5 })).toEqual({ temperature: 21.5 });
    expect(() => updateDaikinUnitSchema.parse({ mode: 'turbo' })).toThrow();
    expect(updateDaikinSettingsSchema.parse({ leftOnAlertHours: null })).toEqual({ leftOnAlertHours: null });
    expect(() => updateDaikinSettingsSchema.parse({ leftOnAlertHours: 5 })).toThrow();
  });
});

describe('Left-on alert', () => {
  const h = (hours: number) => new Date(NOW.getTime() + hours * 3_600_000);

  it('starts the on-period at the first read that finds it on, and clears it when off', () => {
    let state = nextLeftOnState({ onSince: null, alertSentAt: null }, 'on', NOW);
    expect(state.onSince).toEqual(NOW);
    state = nextLeftOnState(state, 'on', h(1));
    expect(state.onSince).toEqual(NOW);
    expect(nextLeftOnState({ onSince: NOW, alertSentAt: h(6) }, 'off', h(7))).toEqual({ onSince: null, alertSentAt: null });
  });

  it('fires once after the chosen hours, only when online and enabled', () => {
    const on = { onSince: NOW, alertSentAt: null };
    expect(shouldSendLeftOnAlert(on, 6, true, h(5.9))).toBe(false);
    expect(shouldSendLeftOnAlert(on, 6, true, h(6))).toBe(true);
    expect(shouldSendLeftOnAlert(on, 6, false, h(7))).toBe(false);
    expect(shouldSendLeftOnAlert(on, null, true, h(7))).toBe(false);
    expect(shouldSendLeftOnAlert({ ...on, alertSentAt: h(6) }, 6, true, h(9))).toBe(false);
  });

  it('writes an email that says which unit and since when', () => {
    const mail = buildLeftOnEmail({
      unitName: 'Camera',
      onSince: NOW,
      now: h(6),
      mode: 'cooling',
      setpoint: 25,
      roomTemperature: 24.2,
      link: 'https://example.test/casa',
    });
    expect(mail.subject).toBe('Camera: condizionatore acceso da 6 h');
    expect(mail.text).toContain('Raffreddamento, 25 °C');
    expect(mail.text).toContain('24.2 °C');
    expect(mail.html).toContain('https://example.test/casa');
  });
});

describe('Secret box', () => {
  it('round-trips a sealed secret and rejects tampering', () => {
    const sealed = sealSecret('refresh-token-123');
    expect(sealed).not.toContain('refresh-token-123');
    expect(openSecret(sealed)).toBe('refresh-token-123');
    const parts = sealed.split('.');
    parts[3] = Buffer.from('other').toString('base64url');
    expect(() => openSecret(parts.join('.'))).toThrow();
  });

  it('signs an expiring value bound to its purpose', () => {
    const signed = signValue('daikin-oauth', 'user-1', 60_000, 1_000);
    expect(verifySignedValue('daikin-oauth', signed, 2_000)).toBe('user-1');
    expect(verifySignedValue('other', signed, 2_000)).toBeNull();
    expect(verifySignedValue('daikin-oauth', signed, 70_000)).toBeNull();
    expect(verifySignedValue('daikin-oauth', signed.replace(/.$/, (c) => (c === 'A' ? 'B' : 'A')), 2_000)).toBeNull();
  });
});
