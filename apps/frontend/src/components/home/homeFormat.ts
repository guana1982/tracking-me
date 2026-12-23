import { format, isToday, isYesterday } from 'date-fns';
import { it } from 'date-fns/locale';

/** "45 min", "2 h 5 min", "1 g 3 h" */
export function formatMinutes(minutes: number): string {
  if (minutes < 1) return 'meno di 1 min';
  const total = Math.round(minutes);
  if (total < 60) return `${total} min`;
  const hours = Math.floor(total / 60);
  if (hours < 24) return total % 60 ? `${hours} h ${total % 60} min` : `${hours} h`;
  return hours % 24 ? `${Math.floor(hours / 24)} g ${hours % 24} h` : `${Math.floor(hours / 24)} g`;
}

export const minutesSince = (isoDate: string) => Math.max(0, (Date.now() - new Date(isoDate).getTime()) / 60_000);

/** "oggi alle 14:20", "ieri alle 9:05", "sab 20 dic alle 18:40" */
export function formatMoment(isoDate: string): string {
  const date = new Date(isoDate);
  const day = isToday(date) ? 'oggi' : isYesterday(date) ? 'ieri' : format(date, 'EEE d MMM', { locale: it });
  return `${day} alle ${format(date, 'H:mm')}`;
}

const decimal = (value: number, digits: number) =>
  value.toLocaleString('it-IT', { minimumFractionDigits: digits, maximumFractionDigits: digits });

export const formatWatts = (watts: number) => `${decimal(watts, watts < 10 ? 1 : 0)} W`;
export const formatKwh = (kwh: number) => `${decimal(kwh, kwh < 10 ? 2 : 1)} kWh`;
export const formatEuro = (euro: number) => `${decimal(euro, 2)} €`;

/** yyyy-MM of today */
export const currentMonth = () => format(new Date(), 'yyyy-MM');
export const todayIndex = (energy: { days: string[] }) => energy.days.indexOf(format(new Date(), 'yyyy-MM-dd'));
