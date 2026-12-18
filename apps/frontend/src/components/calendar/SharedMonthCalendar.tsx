import { type ReactNode, useMemo, useState } from 'react';
import { addDays, endOfMonth, endOfWeek, format, isSameMonth, startOfMonth, startOfWeek } from 'date-fns';
import { it } from 'date-fns/locale';
import { ChevronDown, ChevronLeft, ChevronRight } from 'lucide-react';
import type { SharedCalendarColor, SharedCalendarEventDTO } from '@budget/shared';
import { cn } from '../../lib/utils';
import { italianHoliday } from '../../lib/italianHolidays';
import { YearView, YearsView, yearPageStart } from './CalendarZoom';

/** Chip, dot and swatch classes for each event colour */
export const EVENT_COLORS: Record<SharedCalendarColor, { chip: string; dot: string; label: string }> = {
  blue: { chip: 'bg-blue-100 text-blue-800', dot: 'bg-blue-500', label: 'Blu' },
  emerald: { chip: 'bg-emerald-100 text-emerald-800', dot: 'bg-emerald-500', label: 'Verde' },
  amber: { chip: 'bg-amber-100 text-amber-900', dot: 'bg-amber-500', label: 'Giallo' },
  rose: { chip: 'bg-rose-100 text-rose-800', dot: 'bg-rose-500', label: 'Rosso' },
  violet: { chip: 'bg-violet-100 text-violet-800', dot: 'bg-violet-500', label: 'Viola' },
  slate: { chip: 'bg-slate-200 text-slate-800', dot: 'bg-slate-500', label: 'Grigio' },
};

/** Monday-first weeks covering the whole month, as the grid shows them */
export function monthGridDays(month: Date): Date[] {
  const first = startOfWeek(startOfMonth(month), { weekStartsOn: 1 });
  const last = endOfWeek(endOfMonth(month), { weekStartsOn: 1 });
  const days: Date[] = [];
  for (let cursor = first; cursor <= last; cursor = addDays(cursor, 1)) days.push(cursor);
  return days;
}

/** Whether an event (one day or a span) falls on a yyyy-MM-dd day */
export const eventOnDay = (event: SharedCalendarEventDTO, day: string) =>
  event.date <= day && (event.endDate ?? event.date) >= day;

/** Time shown on a chip: the start on the first day, the end on the last day of a span */
function chipTime(event: SharedCalendarEventDTO, day: string): string | null {
  if (!event.startTime) return null;
  if (day === event.date) return event.startTime;
  if (event.endTime && day === event.endDate) return `→${event.endTime}`;
  return null;
}

interface SharedMonthCalendarProps {
  month: Date;
  selectedDate: string;
  today: string;
  events: SharedCalendarEventDTO[];
  actions?: ReactNode;
  onMonthChange: (month: Date) => void;
  onSelectDate: (date: string) => void;
  onOpenEvent: (event: SharedCalendarEventDTO) => void;
}

const WEEKDAYS = ['Lun', 'Mar', 'Mer', 'Gio', 'Ven', 'Sab', 'Dom'];

/**
 * The food diary's month calendar, larger: each day cell lists its events as
 * coloured chips so the month reads at a glance.
 */
export function SharedMonthCalendar({
  month,
  selectedDate,
  today,
  events,
  actions,
  onMonthChange,
  onSelectDate,
  onOpenEvent,
}: SharedMonthCalendarProps) {
  const days = useMemo(() => monthGridDays(month), [month]);
  const eventsByDay = useMemo(() => {
    const map = new Map<string, SharedCalendarEventDTO[]>();
    for (const day of days) {
      const key = format(day, 'yyyy-MM-dd');
      map.set(key, events.filter((event) => eventOnDay(event, key)));
    }
    return map;
  }, [days, events]);

  // Zoom levels: the month grid, the twelve months of a year, twelve years
  const [zoom, setZoom] = useState<'month' | 'year' | 'years'>('month');
  const [shownYear, setShownYear] = useState(month.getFullYear());
  const [firstYear, setFirstYear] = useState(yearPageStart(month.getFullYear()));
  const todayDate = new Date(`${today}T00:00:00`);

  const zoomOut = () => {
    if (zoom === 'month') {
      setShownYear(month.getFullYear());
      setZoom('year');
    } else if (zoom === 'year') {
      setFirstYear(yearPageStart(shownYear));
      setZoom('years');
    }
  };

  const step = (direction: 1 | -1) => {
    if (zoom === 'month') {
      onMonthChange(direction === 1 ? addDays(endOfMonth(month), 1) : addDays(startOfMonth(month), -1));
    } else if (zoom === 'year') {
      setShownYear((year) => year + direction);
    } else {
      setFirstYear((year) => year + 12 * direction);
    }
  };

  const goToToday = () => {
    onMonthChange(startOfMonth(todayDate));
    onSelectDate(today);
    setZoom('month');
  };

  const stepLabel = { month: 'mese', year: 'anno', years: 'anni' }[zoom];
  const title =
    zoom === 'month'
      ? format(month, 'MMMM yyyy', { locale: it })
      : zoom === 'year'
        ? String(shownYear)
        : `${firstYear} – ${firstYear + 11}`;

  return (
    <section className="card w-full p-3 sm:p-5 lg:p-6" aria-label="Calendario condiviso">
      {actions && <div className="flex flex-wrap items-center justify-end gap-1.5 mb-1">{actions}</div>}

      <div className="flex items-center justify-between gap-3 mb-3 sm:mb-4">
        <button
          type="button"
          onClick={() => step(-1)}
          className="w-11 h-11 sm:w-10 sm:h-10 rounded-xl flex items-center justify-center text-slate-500 hover:bg-slate-100"
          aria-label={zoom === 'years' ? 'Anni precedenti' : `${stepLabel === 'mese' ? 'Mese' : 'Anno'} precedente`}
        >
          <ChevronLeft className="w-5 h-5" />
        </button>
        <div className="text-center">
          {zoom === 'years' ? (
            <h2 className="px-2 py-0.5 text-base sm:text-xl font-semibold text-slate-900 tabular-nums">{title}</h2>
          ) : (
            <button
              type="button"
              onClick={zoomOut}
              className="group inline-flex items-center gap-1 rounded-lg px-2 py-0.5 hover:bg-slate-100"
              aria-label={zoom === 'month' ? `${title}, mostra l'anno` : `${title}, mostra gli anni`}
            >
              <h2 className="text-base sm:text-xl font-semibold text-slate-900 capitalize tabular-nums">{title}</h2>
              <ChevronDown className="w-4 h-4 text-slate-400 group-hover:text-slate-600" />
            </button>
          )}
          <div>
            {zoom === 'month' ? (
              <button type="button" onClick={goToToday} className="mt-0.5 text-xs font-medium text-blue-600 hover:underline">
                {selectedDate === today && isSameMonth(month, todayDate) ? 'Oggi selezionato' : 'Torna a oggi'}
              </button>
            ) : (
              <button type="button" onClick={goToToday} className="mt-0.5 text-xs font-medium text-blue-600 hover:underline">
                Vai a oggi
              </button>
            )}
          </div>
        </div>
        <button
          type="button"
          onClick={() => step(1)}
          className="w-11 h-11 sm:w-10 sm:h-10 rounded-xl flex items-center justify-center text-slate-500 hover:bg-slate-100"
          aria-label={zoom === 'years' ? 'Anni successivi' : `${stepLabel === 'mese' ? 'Mese' : 'Anno'} successivo`}
        >
          <ChevronRight className="w-5 h-5" />
        </button>
      </div>

      {zoom === 'year' && (
        <YearView
          year={shownYear}
          currentMonth={format(month, 'yyyy-MM')}
          today={today}
          onPickMonth={(picked) => {
            onMonthChange(picked);
            // Today in the current month, otherwise the 1st, so the agenda follows
            onSelectDate(isSameMonth(picked, todayDate) ? today : format(picked, 'yyyy-MM-dd'));
            setZoom('month');
          }}
        />
      )}
      {zoom === 'years' && (
        <YearsView
          firstYear={firstYear}
          currentYear={shownYear}
          todayYear={todayDate.getFullYear()}
          onPickYear={(year) => {
            setShownYear(year);
            setZoom('year');
          }}
        />
      )}

      {zoom === 'month' && (
        <div className="grid grid-cols-7 gap-0.5 sm:gap-1.5">
          {WEEKDAYS.map((label) => (
            <div
              key={label}
              className="pb-1 sm:pb-2 text-center text-[9px] sm:text-[11px] font-semibold uppercase tracking-wide text-slate-400"
            >
              {label}
            </div>
          ))}
          {days.map((day) => {
            const value = format(day, 'yyyy-MM-dd');
            const isSelected = value === selectedDate;
            const isToday = value === today;
            const inMonth = isSameMonth(day, month);
            const dayEvents = eventsByDay.get(value) ?? [];
            const holiday = italianHoliday(value);
            const isSunday = day.getDay() === 0;
            const label = `${format(day, 'EEEE d MMMM', { locale: it })}${holiday ? `, ${holiday}` : ''}`;
            return (
              <div
                key={value}
                role="button"
                tabIndex={0}
                onClick={() => onSelectDate(value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    onSelectDate(value);
                  }
                }}
                aria-label={dayEvents.length ? `${label}, ${dayEvents.length} eventi` : label}
                aria-current={isSelected ? 'date' : undefined}
                title={holiday ?? undefined}
                className={cn(
                  'flex flex-col items-stretch min-h-[68px] sm:min-h-[104px] lg:min-h-[116px] rounded-lg sm:rounded-xl p-0.5 sm:p-1.5 text-left cursor-pointer transition-colors outline-none focus-visible:ring-2 focus-visible:ring-blue-400',
                  isSelected
                    ? 'bg-slate-900 text-white shadow-sm'
                    : isToday
                      ? 'bg-blue-50 text-blue-700 ring-1 ring-inset ring-blue-200'
                      : holiday
                        ? inMonth
                          ? 'bg-rose-50/80 text-slate-700 ring-1 ring-inset ring-rose-100 hover:bg-rose-100/70'
                          : 'bg-rose-50/40 text-slate-300 hover:bg-rose-50'
                        : inMonth
                          ? 'text-slate-700 hover:bg-slate-100'
                          : 'text-slate-300 hover:bg-slate-50'
                )}
              >
                <span
                  className={cn(
                    'block text-center text-xs sm:text-sm font-medium leading-5 sm:leading-6',
                    // Holidays and Sundays in red, as on a printed Italian calendar
                    !isSelected && !isToday && (holiday || isSunday) && (inMonth ? 'text-rose-600' : 'text-rose-300')
                  )}
                >
                  {format(day, 'd')}
                </span>
                {holiday && (
                  <span
                    className={cn(
                      'hidden sm:block -mt-0.5 mb-0.5 truncate text-center text-[10px] font-medium leading-tight',
                      isSelected ? 'text-rose-200' : inMonth ? 'text-rose-500/90' : 'text-rose-300'
                    )}
                  >
                    {holiday}
                  </span>
                )}
                <div className={cn('mt-0.5 space-y-0.5 min-w-0', !inMonth && 'opacity-50')}>
                  {dayEvents.slice(0, 3).map((event, index) => (
                    <button
                      key={event.id}
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        onOpenEvent(event);
                      }}
                      title={`${chipTime(event, value) ? `${chipTime(event, value)} ` : ''}${event.title}`}
                      className={cn(
                        'w-full truncate rounded sm:rounded-md px-1 sm:px-1.5 py-px sm:py-0.5 text-left text-[9px] sm:text-[11px] font-medium leading-tight hover:brightness-95',
                        EVENT_COLORS[event.color].chip,
                        // A phone cell fits two chips and the "+N" line
                        index === 2 && 'hidden sm:block'
                      )}
                    >
                      {chipTime(event, value) && (
                        <span className="hidden sm:inline opacity-70 tabular-nums">{chipTime(event, value)} </span>
                      )}
                      {event.title}
                    </button>
                  ))}
                  {dayEvents.length > 2 && (
                    <p
                      className={cn(
                        'px-1 text-[9px] sm:text-[11px] font-medium',
                        isSelected ? 'text-slate-300' : 'text-slate-500',
                        dayEvents.length === 3 && 'sm:hidden'
                      )}
                    >
                      <span className="sm:hidden">+{dayEvents.length - 2}</span>
                      <span className="hidden sm:inline">+{dayEvents.length - 3} {dayEvents.length === 4 ? "altro" : "altri"}</span>
                    </p>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
}
