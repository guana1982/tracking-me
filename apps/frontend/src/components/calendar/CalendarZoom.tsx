import { useMemo } from 'react';
import { format } from 'date-fns';
import { it } from 'date-fns/locale';
import { cn } from '../../lib/utils';
import { italianHoliday } from '../../lib/italianHolidays';
import { monthGridDays } from './SharedMonthCalendar';

/** First year of the 12-year page that holds a year (2020–2031, 2032–2043…) */
export const yearPageStart = (year: number) => year - (((year - 2020) % 12) + 12) % 12;

interface YearViewProps {
  year: number;
  /** Month shown before zooming out, yyyy-MM */
  currentMonth: string;
  today: string;
  onPickMonth: (month: Date) => void;
}

/** Zoomed out: the twelve months of a year as mini calendars, a tap zooms back in */
export function YearView({ year, currentMonth, today, onPickMonth }: YearViewProps) {
  const months = useMemo(() => Array.from({ length: 12 }, (_, index) => new Date(year, index, 1)), [year]);
  return (
    <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-2 sm:gap-3">
      {months.map((month) => {
        const key = format(month, 'yyyy-MM');
        const isCurrent = key === currentMonth;
        const hasToday = today.startsWith(key);
        return (
          <button
            key={key}
            type="button"
            onClick={() => onPickMonth(month)}
            className={cn(
              'flex flex-col justify-start rounded-xl p-2 sm:p-3 text-left transition hover:bg-slate-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-400',
              isCurrent ? 'ring-2 ring-inset ring-slate-900' : 'ring-1 ring-inset ring-slate-100'
            )}
            aria-label={format(month, 'MMMM yyyy', { locale: it })}
            aria-current={isCurrent ? 'date' : undefined}
          >
            <p className={cn('mb-1.5 text-sm font-semibold capitalize', hasToday ? 'text-blue-600' : 'text-slate-800')}>
              {format(month, 'MMMM', { locale: it })}
            </p>
            <MiniMonth month={month} today={today} />
          </button>
        );
      })}
    </div>
  );
}

function MiniMonth({ month, today }: { month: Date; today: string }) {
  const days = useMemo(() => monthGridDays(month), [month]);
  return (
    <div className="grid grid-cols-7 gap-y-0.5 text-center text-[9px] sm:text-[10px] leading-4 tabular-nums" aria-hidden>
      {days.map((day) => {
        const value = format(day, 'yyyy-MM-dd');
        if (day.getMonth() !== month.getMonth()) return <span key={value} />;
        const red = italianHoliday(value) || day.getDay() === 0;
        return (
          <span
            key={value}
            className={cn(
              'mx-auto w-4 rounded-full',
              value === today ? 'bg-blue-600 font-semibold text-white' : red ? 'text-rose-500' : 'text-slate-500'
            )}
          >
            {format(day, 'd')}
          </span>
        );
      })}
    </div>
  );
}

interface YearsViewProps {
  firstYear: number;
  currentYear: number;
  todayYear: number;
  onPickYear: (year: number) => void;
}

/** Zoomed out once more: twelve years at a time */
export function YearsView({ firstYear, currentYear, todayYear, onPickYear }: YearsViewProps) {
  return (
    <div className="grid grid-cols-3 sm:grid-cols-4 gap-2 sm:gap-3">
      {Array.from({ length: 12 }, (_, index) => firstYear + index).map((year) => (
        <button
          key={year}
          type="button"
          onClick={() => onPickYear(year)}
          className={cn(
            'rounded-xl py-5 sm:py-7 text-base sm:text-lg font-semibold tabular-nums transition hover:bg-slate-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-400',
            year === currentYear ? 'ring-2 ring-inset ring-slate-900 text-slate-900' : 'ring-1 ring-inset ring-slate-100',
            year === todayYear ? 'text-blue-600' : year !== currentYear && 'text-slate-700'
          )}
          aria-current={year === currentYear ? 'date' : undefined}
        >
          {year}
        </button>
      ))}
    </div>
  );
}
