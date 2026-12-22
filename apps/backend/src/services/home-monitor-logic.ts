import type { HomeInternetState, HomeOutageStatsDTO, HomePowerState } from '@budget/shared';
import { HOME_PING_INTERVAL_SECONDS } from '@budget/shared';

const MINUTE = 60_000;

/** A pause between pings longer than this breaks the run of pings */
const RUN_GAP_MS = HOME_PING_INTERVAL_SECONDS * 1500;
/** The internet plug must have pinged this long without a break before its word on the power counts */
const STEADY_MS = 3 * MINUTE;

/** Start of the unbroken run of pings that a ping at `now` belongs to */
export function nextAliveSince(lastSeenAt: Date | null, aliveSince: Date | null, now: Date): Date {
  if (!lastSeenAt || !aliveSince) return now;
  return now.getTime() - lastSeenAt.getTime() > RUN_GAP_MS ? now : aliveSince;
}

export interface HomeState {
  power: HomePowerState;
  internet: HomeInternetState;
  powerSince: Date | null;
  internetSince: Date | null;
}

export interface HomeSignals {
  powerSeenAt: Date | null;
  internetSeenAt: Date | null;
  internetAliveSince: Date | null;
}

/**
 * The state after looking at the last pings. Three things could raise a false alarm:
 * - the plugs ping out of phase, so when the line drops one goes silent up to a minute
 *   before the other. The power is off only if the internet plug kept pinging for the
 *   whole silence window after the power plug's last ping;
 * - when the line comes back one plug pings first, so the internet plug must have been
 *   steady for a few minutes before the other's silence means anything;
 * - while this server restarts nobody can ping, so silence counts from its start.
 */
export function nextHomeState(
  prev: HomeState,
  signals: HomeSignals,
  offlineAfterMinutes: number,
  now: Date,
  bootedAt: Date
): HomeState {
  const windowMs = offlineAfterMinutes * MINUTE;
  const t = now.getTime();
  const powerSeen = signals.powerSeenAt?.getTime() ?? null;
  const internetSeen = signals.internetSeenAt?.getTime() ?? null;
  const next: HomeState = { ...prev };

  // Any ping that arrives proves the line works
  const lastSeen = Math.max(powerSeen ?? 0, internetSeen ?? 0);
  if (lastSeen > 0) {
    // Once down, only a newer ping brings it back (not a longer silence window)
    const newSignal = prev.internet !== 'OFFLINE' || lastSeen > (prev.internetSince?.getTime() ?? 0);
    if (t - lastSeen < windowMs && newSignal) {
      if (prev.internet !== 'ONLINE') {
        next.internet = 'ONLINE';
        next.internetSince = new Date(lastSeen);
      }
    } else if (prev.internet !== 'OFFLINE' && t - Math.max(lastSeen, bootedAt.getTime()) >= windowMs) {
      next.internet = 'OFFLINE';
      next.internetSince = new Date(lastSeen);
    }
  }

  if (powerSeen !== null) {
    const newSignal = prev.power !== 'OFF' || powerSeen > (prev.powerSince?.getTime() ?? 0);
    const steadySince = signals.internetAliveSince?.getTime() ?? Infinity;
    if (t - powerSeen < windowMs && newSignal) {
      if (prev.power !== 'ON') {
        next.power = 'ON';
        next.powerSince = new Date(powerSeen);
      }
    } else if (prev.power === 'OFF') {
      // Still off as far as we know, even if the UPS runs out and the line follows
    } else if (
      internetSeen !== null &&
      t - internetSeen < windowMs &&
      internetSeen - powerSeen >= windowMs &&
      internetSeen - steadySince >= STEADY_MS
    ) {
      next.power = 'OFF';
      next.powerSince = new Date(powerSeen);
    } else if (next.internet === 'OFFLINE' && prev.power !== 'UNKNOWN') {
      next.power = 'UNKNOWN';
      next.powerSince = new Date(powerSeen);
    }
  }
  return next;
}

export interface OutageSpan {
  startedAt: Date;
  endedAt: Date | null;
}

/** Totals inside [from, now]: an outage that began before the window counts only its part in it */
export function outageStats(outages: OutageSpan[], from: Date, now: Date): HomeOutageStatsDTO {
  const minutes = outages.map((o) => {
    const start = Math.max(o.startedAt.getTime(), from.getTime());
    return Math.max(0, ((o.endedAt ?? now).getTime() - start) / MINUTE);
  });
  return {
    count: outages.length,
    totalMinutes: Math.round(minutes.reduce((sum, m) => sum + m, 0)),
    longestMinutes: Math.round(Math.max(0, ...minutes)),
  };
}

/** Script for the Shelly app: calls the ping address every minute */
export function buildShellyScript(pingUrl: string): string {
  return `// Tracking Me: segnala ogni minuto che questa presa è accesa
let URL = ${JSON.stringify(pingUrl)};

function ping() {
  Shelly.call("HTTP.GET", { url: URL, timeout: 15 }, function (res, code, msg) {
    if (code !== 0) print("Segnale non inviato:", msg);
    else if (res.code !== 200) print("Risposta inattesa:", res.code);
    else print("Segnale inviato");
  });
}

Timer.set(${HOME_PING_INTERVAL_SECONDS * 1000}, true, ping);
ping();
`;
}
