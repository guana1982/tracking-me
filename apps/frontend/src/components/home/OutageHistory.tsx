import { useMemo, useState } from 'react';
import { addDays, differenceInCalendarDays, format, startOfDay } from 'date-fns';
import { it } from 'date-fns/locale';
import { ChevronRight, Loader2, Trash2, WifiOff, ZapOff } from 'lucide-react';
import { HOME_OUTAGE_NOTE_MAX_LENGTH, type HomeOutageDTO, type HomeOutageKind, type HomeOutageStatsDTO } from '@budget/shared';
import { useDeleteOutage, useHomeOutages, useSetOutageNote } from '../../hooks/useHomeMonitorQueries';
import { cn } from '../../lib/utils';
import { Sheet } from '../kitchen/Sheet';
import { formatMinutes, formatMoment } from './homeFormat';

const RANGES = [
  { days: 7, label: '7 giorni' },
  { days: 30, label: '30 giorni' },
  { days: 90, label: '3 mesi' },
  { days: 365, label: '1 anno' },
];
const KINDS: Record<HomeOutageKind, { label: string; icon: typeof ZapOff; badge: string; cell: string }> = {
  POWER: { label: 'Corrente', icon: ZapOff, badge: 'bg-red-100 text-red-600', cell: 'bg-red-500' },
  INTERNET: { label: 'Internet', icon: WifiOff, badge: 'bg-amber-100 text-amber-700', cell: 'bg-amber-500' },
};
const FIRST_ROWS = 8;

export function OutageHistory({
  monitoringSince,
  readOnly = false,
}: {
  monitoringSince: string | null;
  /** A guest sees the notes but does not write or delete */
  readOnly?: boolean;
}) {
  const [days, setDays] = useState(30);
  const [selected, setSelected] = useState<HomeOutageDTO | null>(null);
  const [showAll, setShowAll] = useState(false);
  const { data, isLoading, error } = useHomeOutages(days);
  const outages = data?.outages ?? [];
  const visible = showAll ? outages : outages.slice(0, FIRST_ROWS);

  return (
    <section className="card space-y-4" aria-labelledby="outage-history">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 id="outage-history" className="font-semibold text-slate-900">Storico</h3>
        <div className="flex rounded-lg bg-slate-100 p-0.5" role="group" aria-label="Periodo">
          {RANGES.map((range) => (
            <button
              key={range.days}
              type="button"
              aria-pressed={days === range.days}
              onClick={() => setDays(range.days)}
              className={cn(
                'min-h-8 rounded-md px-2.5 text-xs font-medium transition-colors',
                days === range.days ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-500 hover:text-slate-700'
              )}
            >
              {range.label}
            </button>
          ))}
        </div>
      </div>

      {isLoading && <Loader2 className="mx-auto my-6 w-5 h-5 animate-spin text-slate-400" />}
      {error && !data && <p className="text-sm text-red-600">{error.message}</p>}
      {data && (
        <>
          <div className="space-y-4">
            <OutageStrip kind="POWER" stats={data.power} outages={outages} days={days} monitoringSince={monitoringSince} />
            <OutageStrip kind="INTERNET" stats={data.internet} outages={outages} days={days} monitoringSince={monitoringSince} />
          </div>

          {outages.length === 0 ? (
            <p className="rounded-xl bg-slate-50 px-4 py-5 text-center text-sm text-slate-500">
              {monitoringSince
                ? 'Nessuna interruzione in questo periodo.'
                : 'Qui troverai ogni interruzione, con inizio, fine e durata.'}
            </p>
          ) : (
            <ul className="-mx-2 divide-y divide-slate-100 border-t border-slate-100 pt-1">
              {visible.map((outage) => (
                <OutageRow key={outage.id} outage={outage} onOpen={() => setSelected(outage)} />
              ))}
            </ul>
          )}
          {outages.length > FIRST_ROWS && (
            <button
              type="button"
              onClick={() => setShowAll(!showAll)}
              className="w-full text-center text-sm font-medium text-blue-600 hover:underline"
            >
              {showAll ? 'Mostra meno' : `Mostra tutte (${outages.length})`}
            </button>
          )}
        </>
      )}

      {selected && <OutageSheet key={selected.id} outage={selected} readOnly={readOnly} onClose={() => setSelected(null)} />}
    </section>
  );
}

/** One cell per day (per week over a year): coloured when something was down in it */
function OutageStrip({
  kind,
  stats,
  outages,
  days,
  monitoringSince,
}: {
  kind: HomeOutageKind;
  stats: HomeOutageStatsDTO;
  outages: HomeOutageDTO[];
  days: number;
  monitoringSince: string | null;
}) {
  const step = days > 90 ? 7 : 1;
  const cells = useMemo(() => {
    const today = startOfDay(new Date());
    const count = Math.ceil(days / step);
    const first = addDays(today, 1 - count * step);
    const known = monitoringSince ? new Date(monitoringSince) : null;
    const result = Array.from({ length: count }, (_, i) => {
      const start = addDays(first, i * step);
      const end = addDays(start, step);
      return { start, isKnown: known !== null && end > known, minutes: 0 };
    });
    for (const outage of outages) {
      if (outage.kind !== kind) continue;
      const from = new Date(outage.startedAt);
      const to = outage.endedAt ? new Date(outage.endedAt) : new Date();
      const firstCell = Math.max(0, Math.floor(differenceInCalendarDays(from, first) / step));
      const lastCell = Math.min(count - 1, Math.floor(differenceInCalendarDays(to, first) / step));
      for (let i = firstCell; i <= lastCell; i += 1) {
        const { start } = result[i];
        const overlap = Math.min(+to, +addDays(start, step)) - Math.max(+from, +start);
        result[i].minutes += Math.max(0, overlap / 60_000);
      }
    }
    return result;
  }, [kind, outages, days, step, monitoringSince]);

  const { label, cell } = KINDS[kind];
  const summary = stats.count
    ? `${stats.count} ${stats.count === 1 ? 'interruzione' : 'interruzioni'}, ${formatMinutes(stats.totalMinutes)} in tutto`
    : monitoringSince
      ? 'nessuna interruzione'
      : 'nessun dato ancora';

  return (
    <div>
      <div className="mb-1.5 flex items-baseline justify-between gap-3">
        <span className="text-sm font-medium text-slate-700">{label}</span>
        <span className="text-right text-xs text-slate-500">{summary}</span>
      </div>
      <div className={cn('flex', days > 30 ? 'gap-px sm:gap-0.5' : 'gap-0.5 sm:gap-1')} role="img" aria-label={`${label}: ${summary}`}>
        {cells.map(({ start, isKnown, minutes }) => {
          const day = format(start, 'd MMM', { locale: it });
          const state = minutes > 0 ? `assente per ${formatMinutes(minutes)}` : isKnown ? 'nessuna interruzione' : 'nessun dato';
          return (
            <span
              key={+start}
              title={`${step > 1 ? `Settimana dal ${day}` : day}: ${state}`}
              className={cn('h-7 min-w-0 flex-1 rounded-sm', minutes > 0 ? cell : isKnown ? 'bg-emerald-200' : 'bg-slate-100')}
            />
          );
        })}
      </div>
      <div className="mt-1 flex justify-between text-[11px] text-slate-400">
        <span>{format(cells[0].start, 'd MMM', { locale: it })}</span>
        <span>oggi</span>
      </div>
    </div>
  );
}

function OutageRow({ outage, onOpen }: { outage: HomeOutageDTO; onOpen: () => void }) {
  const { label, icon: Icon, badge } = KINDS[outage.kind];
  return (
    <li>
      <button
        type="button"
        onClick={onOpen}
        className="flex w-full items-center gap-3 rounded-xl px-2 py-2.5 text-left transition-colors hover:bg-slate-50"
      >
        <span className={cn('shrink-0 rounded-xl p-2', badge)}>
          <Icon className="w-4 h-4" />
        </span>
        <span className="min-w-0 flex-1">
          <span className="block text-sm font-medium text-slate-900">{label} assente</span>
          <span className="block truncate text-xs text-slate-500">
            {formatMoment(outage.startedAt)}
            {outage.note && ` · ${outage.note}`}
          </span>
        </span>
        {outage.endedAt ? (
          <span className="shrink-0 text-sm font-semibold text-slate-700">{formatMinutes(outage.durationMinutes)}</span>
        ) : (
          <span className={cn('shrink-0 rounded-full px-2 py-0.5 text-xs font-semibold', badge)}>in corso</span>
        )}
        <ChevronRight className="w-4 h-4 shrink-0 text-slate-300" />
      </button>
    </li>
  );
}

function OutageSheet({
  outage,
  readOnly,
  onClose,
}: {
  outage: HomeOutageDTO;
  readOnly: boolean;
  onClose: () => void;
}) {
  const [note, setNote] = useState(outage.note ?? '');
  const save = useSetOutageNote();
  const remove = useDeleteOutage();
  const { label, icon: Icon } = KINDS[outage.kind];
  const error = save.error ?? remove.error;

  return (
    <Sheet
      isOpen
      onClose={onClose}
      title={`${label} assente`}
      subtitle={outage.endedAt ? `Durata ${formatMinutes(outage.durationMinutes)}` : 'Ancora in corso'}
      icon={<Icon className="w-5 h-5" />}
      footer={
        readOnly ? undefined : (
          <div className="flex items-center justify-between gap-2">
            {outage.endedAt ? (
              <button
                type="button"
                disabled={remove.isPending}
                onClick={() => {
                  if (window.confirm('Eliminare questa interruzione dallo storico?')) remove.mutate(outage.id, { onSuccess: onClose });
                }}
                className="inline-flex min-h-10 items-center gap-1.5 rounded-lg px-2 text-sm font-medium text-red-600 hover:bg-red-50"
              >
                <Trash2 className="w-4 h-4" /> Elimina
              </button>
            ) : (
              <span />
            )}
            <button
              type="button"
              className="btn btn-primary"
              disabled={save.isPending}
              onClick={() => save.mutate({ id: outage.id, note: note.trim() || null }, { onSuccess: onClose })}
            >
              Salva
            </button>
          </div>
        )
      }
    >
      <div className="space-y-4">
        <dl className="grid grid-cols-2 gap-3 text-sm">
          <div>
            <dt className="text-xs text-slate-500">Inizio</dt>
            <dd className="font-medium text-slate-900">{formatMoment(outage.startedAt)}</dd>
          </div>
          <div>
            <dt className="text-xs text-slate-500">Fine</dt>
            <dd className="font-medium text-slate-900">{outage.endedAt ? formatMoment(outage.endedAt) : 'in corso'}</dd>
          </div>
        </dl>
        <p className="text-xs text-slate-500">{outage.alerted ? 'Avviso inviato per email.' : 'Nessun avviso inviato.'}</p>
        {readOnly ? (
          outage.note && (
            <div>
              <p className="label">Nota</p>
              <p className="whitespace-pre-wrap text-sm text-slate-700">{outage.note}</p>
            </div>
          )
        ) : (
          <div>
            <label className="label" htmlFor="outage-note">Nota</label>
            <textarea
              id="outage-note"
              className="input min-h-24"
              maxLength={HOME_OUTAGE_NOTE_MAX_LENGTH}
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder="Es. scattato il salvavita, riarmato da Anna"
            />
          </div>
        )}
        {error && <p className="text-sm text-red-600">{error.message}</p>}
      </div>
    </Sheet>
  );
}
