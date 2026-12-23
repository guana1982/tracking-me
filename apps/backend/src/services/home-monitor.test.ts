import { describe, expect, it } from 'vitest';
import { homeContactInputSchema, updateHomeContactSchema, updateHomeMonitorSchema } from '@budget/shared';
import {
  buildShellyScript,
  type HomeState,
  nextAliveSince,
  nextHomeState,
  outageStats,
  wantsAlert,
} from './home-monitor-logic.js';
import { buildHomeAlertEmail, formatDuration } from './home-monitor-mail.js';

const T0 = Date.UTC(2026, 11, 22, 10, 0, 0);
const at = (seconds: number) => new Date(T0 + seconds * 1000);
const BLANK: HomeState = { power: 'UNKNOWN', internet: 'UNKNOWN', powerSince: null, internetSince: null };

/**
 * Plays the plugs second by second: POWER pings at :00, INTERNET at :offset.
 * Evaluates on each ping and every 30 seconds, like the server.
 */
function simulate(options: {
  until: number;
  offset?: number;
  powerUp: (s: number) => boolean;
  internetUp: (s: number) => boolean;
  serverUp?: (s: number) => boolean;
  bootedAt?: number;
}) {
  const { until, offset = 40, powerUp, internetUp, serverUp = () => true, bootedAt = -100_000 } = options;
  let state = BLANK;
  let powerSeenAt: Date | null = null;
  let internetSeenAt: Date | null = null;
  let internetAliveSince: Date | null = null;
  const changes: string[] = [];
  for (let s = 0; s <= until; s += 1) {
    if (!serverUp(s)) continue;
    const now = at(s);
    const powerPing = s % 60 === 0 && powerUp(s);
    const internetPing = s % 60 === offset && internetUp(s);
    if (powerPing) powerSeenAt = now;
    if (internetPing) {
      internetAliveSince = nextAliveSince(internetSeenAt, internetAliveSince, now);
      internetSeenAt = now;
    }
    if (!powerPing && !internetPing && s % 30 !== 15) continue;
    const next = nextHomeState(state, { powerSeenAt, internetSeenAt, internetAliveSince }, 3, now, at(bootedAt));
    if (next.power !== state.power) changes.push(`power ${next.power}`);
    if (next.internet !== state.internet) changes.push(`internet ${next.internet}`);
    state = next;
  }
  return { state, changes };
}

const STARTUP = ['power ON', 'internet ONLINE'];
const sorted = (items: string[]) => [...items].sort();
const afterStartup = (changes: string[]) => {
  expect(sorted(changes.slice(0, 2))).toEqual(sorted(STARTUP));
  return changes.slice(2);
};

describe('nextHomeState', () => {
  it('reports a power cut while the UPS keeps the line up, then its return', () => {
    const cut = (s: number) => s < 610 || s > 3000;
    const { changes, state } = simulate({ until: 3600, powerUp: cut, internetUp: () => true });
    expect(afterStartup(changes)).toEqual(['power OFF', 'power ON']);
    expect(state.powerSince).toEqual(at(3060));
  });

  it('dates the cut from the last ping of the power plug', () => {
    const { state } = simulate({ until: 1200, powerUp: (s) => s < 610, internetUp: () => true });
    expect(state).toMatchObject({ power: 'OFF', internet: 'ONLINE', powerSince: at(600) });
  });

  it('never reads a dropped line as a power cut, whenever it drops and however the plugs are phased', () => {
    for (const offset of [1, 20, 40, 59]) {
      for (let drop = 600; drop < 660; drop += 7) {
        for (const length of [60, 100, 150, 170, 200, 260, 1800]) {
          const up = (s: number) => s < drop || s > drop + length;
          const { changes } = simulate({ until: 4000, offset, powerUp: up, internetUp: up });
          expect(changes).not.toContain('power OFF');
        }
      }
    }
  });

  it('says the power is unknown while the line is down', () => {
    const up = (s: number) => s < 610;
    const { changes } = simulate({ until: 1800, powerUp: up, internetUp: up });
    expect(sorted(afterStartup(changes))).toEqual(['internet OFFLINE', 'power UNKNOWN']);
  });

  it('keeps the power off when the UPS battery runs out too', () => {
    const { changes, state } = simulate({ until: 9000, powerUp: (s) => s < 610, internetUp: (s) => s < 5000 });
    expect(afterStartup(changes)).toEqual(['power OFF', 'internet OFFLINE']);
    expect(state.power).toBe('OFF');
  });

  it('finds the power cut when only the line comes back', () => {
    const { state } = simulate({
      until: 4000,
      powerUp: (s) => s < 610,
      internetUp: (s) => s < 610 || s > 2000,
    });
    expect(state).toMatchObject({ power: 'OFF', internet: 'ONLINE' });
  });

  it('raises nothing while the server itself restarts', () => {
    const { changes } = simulate({
      until: 3000,
      powerUp: () => true,
      internetUp: () => true,
      serverUp: (s) => s < 600 || s > 1200,
      bootedAt: 1200,
    });
    expect(afterStartup(changes)).toEqual([]);
  });

  it('counts the line as up when only the plug on the UPS is silent', () => {
    const { state } = simulate({ until: 1800, powerUp: () => true, internetUp: (s) => s < 600 });
    expect(state).toMatchObject({ power: 'ON', internet: 'ONLINE' });
  });

  it('does not end an outage because the silence window got longer', () => {
    const prev: HomeState = { power: 'OFF', internet: 'ONLINE', powerSince: at(0), internetSince: at(-9000) };
    const signals = { powerSeenAt: at(0), internetSeenAt: at(300), internetAliveSince: at(-9000) };
    expect(nextHomeState(prev, signals, 15, at(301), at(-9000)).power).toBe('OFF');
  });

  it('knows nothing before the first ping', () => {
    const none = { powerSeenAt: null, internetSeenAt: null, internetAliveSince: null };
    expect(nextHomeState(BLANK, none, 3, at(0), at(-9000))).toEqual(BLANK);
  });
});

describe('outageStats', () => {
  it('counts only the part inside the window, and running outages up to now', () => {
    const spans = [
      { startedAt: at(-3600), endedAt: at(600) },
      { startedAt: at(1800), endedAt: null },
    ];
    expect(outageStats(spans, at(0), at(3600))).toEqual({ count: 2, totalMinutes: 40, longestMinutes: 30 });
    expect(outageStats([], at(0), at(3600))).toEqual({ count: 0, totalMinutes: 0, longestMinutes: 0 });
  });
});

describe('alert emails', () => {
  const base = { homeName: 'Casa <1>', startedAt: at(0), endedAt: null, power: 'UNKNOWN' as const, hasUps: true, link: null };

  it('tells the time in Italy and escapes the home name', () => {
    const mail = buildHomeAlertEmail({ ...base, kind: 'POWER' });
    expect(mail.subject).toBe('Casa <1>: manca la corrente');
    expect(mail.text).toContain('11:00');
    expect(mail.html).toContain('Casa &lt;1&gt;');
    expect(mail.html).not.toContain('href');
  });

  it('warns about the food only after a long cut', () => {
    expect(buildHomeAlertEmail({ ...base, kind: 'POWER', endedAt: at(3600) }).text).not.toContain('alimenti');
    expect(buildHomeAlertEmail({ ...base, kind: 'POWER', endedAt: at(5 * 3600) }).text).toContain('alimenti');
  });

  it('does not blame the internet alone when there is no UPS', () => {
    const without = buildHomeAlertEmail({ ...base, kind: 'INTERNET', hasUps: false });
    expect(without.subject).toContain('forse manca la corrente');
    expect(buildHomeAlertEmail({ ...base, kind: 'INTERNET' }).subject).toContain('internet non risponde');
    const back = buildHomeAlertEmail({ ...base, kind: 'INTERNET', hasUps: false, endedAt: at(3600), power: 'ON' });
    expect(back.text).toContain('Nessun segnale per circa 1 h');
  });

  it('tells who follows the power about a silent home only without a UPS', () => {
    const keyHolder = { notifyPower: true, notifyInternet: false };
    expect(wantsAlert(keyHolder, 'INTERNET', false)).toBe(true);
    expect(wantsAlert(keyHolder, 'INTERNET', true)).toBe(false);
    expect(wantsAlert({ notifyPower: false, notifyInternet: false }, 'INTERNET', false)).toBe(false);
  });

  it('formats durations', () => {
    expect([10, 45 * 60, 7500, 27 * 3600].map((s) => formatDuration(s * 1000))).toEqual([
      '1 min',
      '45 min',
      '2 h 5 min',
      '1 g 3 h',
    ]);
  });
});

describe('settings and script', () => {
  it('leaves out what a partial update does not name', () => {
    expect(updateHomeContactSchema.parse({ name: 'Anna' })).toEqual({ name: 'Anna' });
    expect(updateHomeMonitorSchema.safeParse({ offlineAfterMinutes: 1 }).success).toBe(false);
  });

  it('accepts a contact with only a phone, not one with nothing', () => {
    expect(homeContactInputSchema.parse({ name: 'Anna', phone: '+39 333 1234567' })).toEqual({
      name: 'Anna',
      email: null,
      phone: '+39 333 1234567',
      notifyPower: true,
      notifyInternet: false,
      pageAccess: false,
      canControlAc: false,
    });
    expect(homeContactInputSchema.safeParse({ name: 'Anna' }).success).toBe(false);
    // Page access goes by the Google email: a phone alone cannot open it
    expect(homeContactInputSchema.safeParse({ name: 'Anna', phone: '+39 333 1234567', pageAccess: true }).success).toBe(false);
    expect(homeContactInputSchema.safeParse({ name: 'Anna', phone: 'javascript:1' }).success).toBe(false);
  });

  it('puts the address in a script that is valid JavaScript', () => {
    const script = buildShellyScript('https://api.example.com/casa/ping/abc');
    expect(script).toContain('"https://api.example.com/casa/ping/abc"');
    expect(() => new Function(script)).not.toThrow();
  });
});
