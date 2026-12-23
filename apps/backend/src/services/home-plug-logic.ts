const HOUR_MS = 3_600_000;
/** More than the plug can carry: the counter jumped for another reason, e.g. the plug was replaced */
const MAX_PLUG_W = 3_700;

/** Wh used since the last report. The counter starting over from zero counts from zero */
export function energySince(last: { wh: number; at: Date } | null, counterWh: number, now: Date): number {
  if (!last) return 0;
  const used = counterWh >= last.wh ? counterWh - last.wh : counterWh;
  const possible = (MAX_PLUG_W * Math.max(0, now.getTime() - last.at.getTime())) / HOUR_MS + 50;
  return used <= possible ? used : 0;
}

/** Shares energy over the UTC hours between two reports, which may be far apart after an outage */
export function spreadOverHours(wh: number, from: Date, to: Date): { hour: Date; wh: number }[] {
  const start = from.getTime();
  const end = to.getTime();
  const floor = (t: number) => Math.floor(t / HOUR_MS) * HOUR_MS;
  if (wh <= 0) return [];
  if (end <= start) return [{ hour: new Date(floor(end)), wh }];
  const parts: { hour: Date; wh: number }[] = [];
  for (let hour = floor(start); hour < end; hour += HOUR_MS) {
    const overlap = Math.min(end, hour + HOUR_MS) - Math.max(start, hour);
    parts.push({ hour: new Date(hour), wh: (wh * overlap) / (end - start) });
  }
  return parts;
}

const romeFormat = new Intl.DateTimeFormat('en-CA', {
  timeZone: 'Europe/Rome',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
  hour: '2-digit',
  hourCycle: 'h23',
});

/** Day (yyyy-MM-dd) and hour in Italy, whatever the server's own time zone */
export function romeTime(date: Date): { day: string; hour: number } {
  const parts = Object.fromEntries(romeFormat.formatToParts(date).map((p) => [p.type, p.value]));
  return { day: `${parts.year}-${parts.month}-${parts.day}`, hour: Number(parts.hour) };
}

/** yyyy-MM moved by n months */
export function shiftMonth(month: string, n: number): string {
  const [year, m] = month.split('-').map(Number);
  return new Date(Date.UTC(year, m - 1 + n, 1)).toISOString().slice(0, 7);
}

export function daysOfMonth(month: string): string[] {
  const [year, m] = month.split('-').map(Number);
  const count = new Date(Date.UTC(year, m, 0)).getUTCDate();
  return Array.from({ length: count }, (_, i) => `${month}-${String(i + 1).padStart(2, '0')}`);
}
