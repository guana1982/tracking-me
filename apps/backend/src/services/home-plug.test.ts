import { describe, expect, it, vi } from 'vitest';
import { homePlugReportSchema } from '@budget/shared';
import { buildShellyScript } from './home-monitor-logic.js';
import { buildHomeMonthlyEmail } from './home-monitor-mail.js';
import { daysOfMonth, energySince, romeTime, shiftMonth, spreadOverHours } from './home-plug-logic.js';
import { pendingCommand } from './home-plug.service.js';

const at = (iso: string) => new Date(iso);

describe('energySince', () => {
  const last = { wh: 1000, at: at('2026-12-27T10:00:00Z') };
  it('is the growth of the counter, nothing on the first report', () => {
    expect(energySince(null, 5000, at('2026-12-27T10:01:00Z'))).toBe(0);
    expect(energySince(last, 1012.5, at('2026-12-27T10:05:00Z'))).toBe(12.5);
  });
  it('starts from zero again when the counter was reset', () => {
    expect(energySince(last, 3, at('2026-12-27T10:05:00Z'))).toBe(3);
  });
  it('ignores a jump no plug could have carried', () => {
    expect(energySince(last, 90_000, at('2026-12-27T10:05:00Z'))).toBe(0);
  });
});

describe('spreadOverHours', () => {
  it('splits by time and keeps the total', () => {
    const parts = spreadOverHours(60, at('2026-12-27T10:30:00Z'), at('2026-12-27T12:00:00Z'));
    expect(parts.map((p) => [p.hour.toISOString().slice(11, 16), Math.round(p.wh)])).toEqual([
      ['10:00', 20],
      ['11:00', 40],
    ]);
  });
  it('gives nothing for no energy', () => {
    expect(spreadOverHours(0, at('2026-12-27T10:30:00Z'), at('2026-12-27T12:00:00Z'))).toEqual([]);
  });
});

describe('Italian calendar', () => {
  it('puts an evening UTC hour on the next day', () => {
    expect(romeTime(at('2026-12-31T23:00:00Z'))).toEqual({ day: '2027-01-01', hour: 0 });
    expect(romeTime(at('2026-07-31T22:00:00Z'))).toEqual({ day: '2026-08-01', hour: 0 });
  });
  it('moves across years and knows leap days', () => {
    expect(shiftMonth('2027-01', -1)).toBe('2026-12');
    expect(daysOfMonth('2028-02')).toHaveLength(29);
  });
});

describe('pendingCommand', () => {
  it('drops a command that is too old to be safe', () => {
    const wantedAt = at('2026-12-27T10:00:00Z');
    expect(pendingCommand({ wantedOn: false, wantedAt }, at('2026-12-27T10:01:00Z'))).toBe(false);
    expect(pendingCommand({ wantedOn: false, wantedAt }, at('2026-12-27T10:05:00Z'))).toBeNull();
    expect(pendingCommand({ wantedOn: null, wantedAt: null }, wantedAt)).toBeNull();
  });
});

describe('homePlugReportSchema', () => {
  it('never fails on a missing or odd measure', () => {
    expect(homePlugReportSchema.parse({ on: true, w: 'x' })).toEqual({ on: true, w: null, wh: null });
  });
});

describe('the script in the plug', () => {
  /** Runs the real script against a pretend Shelly */
  function run(answers: unknown[]) {
    const timers: { ms: number; repeat: boolean; fn: () => void }[] = [];
    const posts: { url: string; body: string }[] = [];
    const sets: unknown[] = [];
    const Shelly = {
      getComponentStatus: () => ({ output: true, apower: 42.1, aenergy: { total: 1234.5 } }),
      call: (method: string, params: never, done?: (...args: unknown[]) => void) => {
        if (method === 'HTTP.POST') {
          posts.push(params);
          const answer = answers.shift();
          if (answer === 'ERROR') done?.(null, -104, 'timeout');
          else if (answer !== undefined) done?.({ code: 200, body: JSON.stringify(answer) }, 0, '');
          return;
        }
        sets.push({ method, params });
        done?.({}, 0, '');
      },
    };
    const Timer = { set: (ms: number, repeat: boolean, fn: () => void) => timers.push({ ms, repeat, fn }) };
    new Function('Shelly', 'Timer', 'print', buildShellyScript('https://x.it/casa/ping/abc'))(Shelly, Timer, vi.fn());
    const next = () => timers.filter((t) => !t.repeat).at(-1)!;
    return { posts, sets, timers, next };
  }

  it('reports state and meter, and comes back on after a power cut', () => {
    const { posts, sets, next } = run([{}]);
    expect(sets[0]).toEqual({ method: 'Switch.SetConfig', params: { id: 0, config: { initial_state: 'on' } } });
    expect(JSON.parse(posts[0].body)).toEqual({ on: true, w: 42.1, wh: 1234.5 });
    next().fn();
    expect(posts).toHaveLength(2);
  });

  it('carries out a command and reports again right away', () => {
    const { posts, sets, next } = run([{ on: false }, {}]);
    expect(sets.at(-1)).toEqual({ method: 'Switch.Set', params: { id: 0, on: false } });
    expect(next().ms).toBe(500);
    next().fn();
    expect(posts).toHaveLength(2);
  });

  it('tries again after an error, and when an answer never comes', () => {
    const failed = run(['ERROR']);
    expect(failed.next().ms).toBe(10_000);
    const stuck = run([]);
    const watchdog = stuck.timers.find((t) => t.repeat)!;
    watchdog.fn();
    watchdog.fn();
    expect(stuck.posts).toHaveLength(1);
    watchdog.fn();
    expect(stuck.posts).toHaveLength(2);
  });
});

describe('buildHomeMonthlyEmail', () => {
  it('sums up the month', () => {
    const mail = buildHomeMonthlyEmail({
      homeName: 'Casa',
      link: 'https://x.it/casa',
      outages: {
        power: { count: 1, totalMinutes: 95, longestMinutes: 95 },
        internet: { count: 0, totalMinutes: 0, longestMinutes: 0 },
      },
      energy: {
        month: '2026-12', days: [], totalKwh: 30, totalCost: 7.5, previousKwh: 25, previousCost: 6.25, kwhPrice: 0.25, firstMonth: '2026-11',
        plugs: [{ role: 'POWER', kwh: 30, cost: 7.5, dailyKwh: [] }],
      },
    });
    expect(mail.subject).toBe('Casa: i consumi di dicembre 2026');
    expect(mail.text).toContain('30,0 kWh, circa 7,50 €');
    expect(mail.text).toContain('5,0 kWh in più');
    expect(mail.text).toContain('Corrente: 1 interruzione, 1 h 35 min');
  });
});
