import { useEffect, useState } from 'react';
import { CalendarPlus, Check, Clock, Loader2, Pencil, Trash2 } from 'lucide-react';
import { format, parseISO } from 'date-fns';
import { it } from 'date-fns/locale';
import {
  SHARED_CALENDAR_COLORS,
  SHARED_CALENDAR_NOTES_MAX_LENGTH,
  type SharedCalendarColor,
  type SharedCalendarEventDTO,
  type SharedCalendarEventInputDTO,
} from '@budget/shared';
import { Sheet } from '../kitchen/Sheet';
import { EVENT_COLORS } from './SharedMonthCalendar';
import { cn } from '../../lib/utils';

const minutes = (time: string) => Number(time.slice(0, 2)) * 60 + Number(time.slice(3, 5));
const hhmm = (total: number) => `${String(Math.floor(total / 60)).padStart(2, '0')}:${String(total % 60).padStart(2, '0')}`;

interface EventSheetProps {
  isOpen: boolean;
  /** Existing event to edit, or the day a new one starts on */
  event?: SharedCalendarEventDTO;
  defaultDate: string;
  isSaving: boolean;
  isDeleting: boolean;
  error: string | null;
  onClose: () => void;
  onSave: (data: SharedCalendarEventInputDTO) => void;
  onDelete?: () => void;
}

export function EventSheet({
  isOpen,
  event,
  defaultDate,
  isSaving,
  isDeleting,
  error,
  onClose,
  onSave,
  onDelete,
}: EventSheetProps) {
  const [title, setTitle] = useState('');
  const [date, setDate] = useState(defaultDate);
  const [multiDay, setMultiDay] = useState(false);
  const [endDate, setEndDate] = useState('');
  const [allDay, setAllDay] = useState(true);
  const [startTime, setStartTime] = useState('');
  const [endTime, setEndTime] = useState('');
  const [color, setColor] = useState<SharedCalendarColor>('blue');
  const [notes, setNotes] = useState('');

  useEffect(() => {
    if (!isOpen) return;
    setTitle(event?.title ?? '');
    setDate(event?.date ?? defaultDate);
    setMultiDay(Boolean(event?.endDate));
    setEndDate(event?.endDate ?? '');
    setAllDay(!event?.startTime);
    setStartTime(event?.startTime ?? '');
    setEndTime(event?.endTime ?? '');
    setColor(event?.color ?? 'blue');
    setNotes(event?.notes ?? '');
  }, [isOpen, event, defaultDate]);

  /** Switching to a timed event proposes 09:00–10:00, which is quicker to adjust than an empty picker */
  const chooseAllDay = (value: boolean) => {
    setAllDay(value);
    if (!value && !startTime) {
      setStartTime('09:00');
      if (!endTime) setEndTime('10:00');
    }
  };

  /** Keep the length of the event when the start moves */
  const changeStartTime = (value: string) => {
    if (value && !multiDay && startTime && endTime && endTime > startTime) {
      const end = minutes(value) + minutes(endTime) - minutes(startTime);
      if (end < 24 * 60) setEndTime(hhmm(end));
    }
    setStartTime(value);
  };

  const endBeforeStart = multiDay && endDate !== '' && endDate < date;
  const timeBeforeStart = !multiDay && !allDay && startTime && endTime && endTime < startTime;
  const canSave = title.trim() && date && (allDay || startTime) && !endBeforeStart && !timeBeforeStart;

  const handleSave = () => {
    if (!canSave) return;
    onSave({
      title: title.trim(),
      date,
      endDate: multiDay && endDate ? endDate : null,
      startTime: allDay ? null : startTime,
      endTime: allDay ? null : endTime || null,
      color,
      notes: notes.trim() || null,
    });
  };

  return (
    <Sheet
      isOpen={isOpen}
      onClose={onClose}
      title={event ? 'Modifica evento' : 'Nuovo evento'}
      subtitle={
        event?.createdByName
          ? `Aggiunto da ${event.createdByName} il ${format(parseISO(event.createdAt), 'd MMM', { locale: it })}`
          : undefined
      }
      icon={event ? <Pencil className="w-5 h-5" /> : <CalendarPlus className="w-5 h-5" />}
      footer={
        <div className="flex items-center gap-2">
          {event && onDelete && (
            <button
              type="button"
              onClick={onDelete}
              disabled={isDeleting}
              className="btn btn-secondary text-red-600"
              aria-label="Elimina evento"
            >
              {isDeleting ? <Loader2 className="w-4 h-4 animate-spin" /> : <Trash2 className="w-4 h-4" />}
            </button>
          )}
          <button type="button" onClick={handleSave} disabled={!canSave || isSaving} className="btn btn-primary flex-1">
            {isSaving && <Loader2 className="w-4 h-4 mr-2 animate-spin" />}
            Salva
          </button>
        </div>
      }
    >
      <div className="space-y-4">
        <div>
          <label className="label" htmlFor="ev-title">Titolo</label>
          <input
            id="ev-title"
            className="input"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="Es. Cena dai nonni"
            maxLength={120}
            autoFocus={!event}
          />
        </div>

        <div className={cn('grid gap-3', multiDay && 'grid-cols-2')}>
          <div>
            <label className="label" htmlFor="ev-date">{multiDay ? 'Dal' : 'Giorno'}</label>
            <input id="ev-date" type="date" className="input" value={date} onChange={(e) => setDate(e.target.value)} />
          </div>
          {multiDay && (
            <div>
              <label className="label" htmlFor="ev-end">Al</label>
              <input
                id="ev-end"
                type="date"
                className="input"
                value={endDate}
                min={date}
                onChange={(e) => setEndDate(e.target.value)}
              />
            </div>
          )}
        </div>
        {endBeforeStart && <p className="-mt-2 text-sm text-red-600">La fine non può essere prima dell'inizio.</p>}

        <label className="flex items-center gap-2 -mt-1 text-sm text-slate-700 cursor-pointer w-fit">
          <input
            type="checkbox"
            className="h-4 w-4 rounded border-slate-300"
            checked={multiDay}
            onChange={(e) => {
              setMultiDay(e.target.checked);
              if (e.target.checked && !endDate) setEndDate(date);
            }}
          />
          Più giorni
        </label>

        <div>
          <p className="label">Orario</p>
          <div className="grid grid-cols-2 gap-1 rounded-xl bg-slate-100 p-1" role="radiogroup" aria-label="Orario">
            {[
              { value: true, label: 'Tutto il giorno' },
              { value: false, label: 'Con orario' },
            ].map((option) => (
              <button
                key={option.label}
                type="button"
                role="radio"
                aria-checked={allDay === option.value}
                onClick={() => chooseAllDay(option.value)}
                className={cn(
                  'flex items-center justify-center gap-1.5 rounded-lg py-2 text-sm font-medium transition',
                  allDay === option.value ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-500 hover:text-slate-700'
                )}
              >
                {!option.value && <Clock className="w-3.5 h-3.5" />}
                {option.label}
              </button>
            ))}
          </div>
        </div>

        {!allDay && (
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="label" htmlFor="ev-start">{multiDay ? 'Inizio (primo giorno)' : 'Dalle'}</label>
              <input
                id="ev-start"
                type="time"
                className="input"
                value={startTime}
                onChange={(e) => changeStartTime(e.target.value)}
              />
            </div>
            <div>
              <label className="label" htmlFor="ev-end-time">{multiDay ? 'Fine (ultimo giorno)' : 'Alle (facoltativo)'}</label>
              <input id="ev-end-time" type="time" className="input" value={endTime} onChange={(e) => setEndTime(e.target.value)} />
            </div>
          </div>
        )}
        {timeBeforeStart && <p className="-mt-2 text-sm text-red-600">L'ora di fine è prima di quella di inizio.</p>}

        <div>
          <p className="label">Colore</p>
          <div className="flex gap-2">
            {SHARED_CALENDAR_COLORS.map((value) => (
              <button
                key={value}
                type="button"
                onClick={() => setColor(value)}
                className={cn(
                  'w-8 h-8 rounded-full flex items-center justify-center ring-offset-2 transition',
                  EVENT_COLORS[value].dot,
                  color === value ? 'ring-2 ring-slate-900' : 'hover:scale-105'
                )}
                aria-label={EVENT_COLORS[value].label}
                aria-pressed={color === value}
              >
                {color === value && <Check className="w-4 h-4 text-white" />}
              </button>
            ))}
          </div>
        </div>

        <div>
          <label className="label" htmlFor="ev-notes">Note (facoltative)</label>
          <textarea
            id="ev-notes"
            className="input min-h-[72px]"
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            maxLength={SHARED_CALENDAR_NOTES_MAX_LENGTH}
            placeholder="Dove, cosa portare…"
          />
        </div>

        {error && <p className="text-sm text-red-600">{error}</p>}
      </div>
    </Sheet>
  );
}
