/**
 * Italian national public holidays, computed per year (no API, no table to keep
 * up to date). Easter follows the Gregorian computus.
 */

const pad = (n: number) => String(n).padStart(2, '0');
const ymd = (year: number, month: number, day: number) => `${year}-${pad(month)}-${pad(day)}`;

/** Easter Sunday as [month, day] (anonymous Gregorian algorithm) */
export function easterSunday(year: number): [number, number] {
  const a = year % 19;
  const b = Math.floor(year / 100);
  const c = year % 100;
  const d = Math.floor(b / 4);
  const e = b % 4;
  const f = Math.floor((b + 8) / 25);
  const g = Math.floor((b - f + 1) / 3);
  const h = (19 * a + b - d - g + 15) % 30;
  const i = Math.floor(c / 4);
  const k = c % 4;
  const l = (32 + 2 * e + 2 * i - h - k) % 7;
  const m = Math.floor((a + 11 * h + 22 * l) / 451);
  const month = Math.floor((h + l - 7 * m + 114) / 31);
  const day = ((h + l - 7 * m + 114) % 31) + 1;
  return [month, day];
}

const cache = new Map<number, Map<string, string>>();

/** yyyy-MM-dd -> holiday name, for one year */
export function italianHolidays(year: number): Map<string, string> {
  const cached = cache.get(year);
  if (cached) return cached;

  const [easterMonth, easterDay] = easterSunday(year);
  const easterMonday = new Date(Date.UTC(year, easterMonth - 1, easterDay + 1));

  const holidays = new Map<string, string>([
    [ymd(year, 1, 1), 'Capodanno'],
    [ymd(year, 1, 6), 'Epifania'],
    [ymd(year, easterMonth, easterDay), 'Pasqua'],
    [ymd(year, easterMonday.getUTCMonth() + 1, easterMonday.getUTCDate()), "Lunedì dell'Angelo"],
    [ymd(year, 4, 25), 'Festa della Liberazione'],
    [ymd(year, 5, 1), 'Festa dei Lavoratori'],
    [ymd(year, 6, 2), 'Festa della Repubblica'],
    [ymd(year, 8, 15), 'Ferragosto'],
    [ymd(year, 11, 1), 'Ognissanti'],
    [ymd(year, 12, 8), 'Immacolata Concezione'],
    [ymd(year, 12, 25), 'Natale'],
    [ymd(year, 12, 26), 'Santo Stefano'],
  ]);
  // National holiday again from 2026 (L. 151/2025)
  if (year >= 2026) holidays.set(ymd(year, 10, 4), "San Francesco d'Assisi");

  cache.set(year, holidays);
  return holidays;
}

/** Holiday name for a yyyy-MM-dd day, or null */
export function italianHoliday(day: string): string | null {
  return italianHolidays(Number(day.slice(0, 4))).get(day) ?? null;
}
