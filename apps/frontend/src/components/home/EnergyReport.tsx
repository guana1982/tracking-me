import { useState } from 'react';
import { addMonths, format, parseISO } from 'date-fns';
import { it } from 'date-fns/locale';
import { ChevronLeft, ChevronRight, Loader2 } from 'lucide-react';
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { HOME_PLUG_NAMES, type HomeDeviceRole, type HomeEnergyDTO, type HomeMonitorDTO } from '@budget/shared';
import { useHomeEnergy, useUpdateHomeMonitor } from '../../hooks/useHomeMonitorQueries';
import { Toggle } from './AlertSettings';
import { currentMonth, formatEuro, formatKwh } from './homeFormat';

const COLORS: Record<HomeDeviceRole, string> = { POWER: '#2a78d6', INTERNET: '#eb6834' };
const monthLabel = (month: string) => format(parseISO(`${month}-01`), 'MMMM yyyy', { locale: it });
const moveMonth = (month: string, n: number) => format(addMonths(parseISO(`${month}-01`), n), 'yyyy-MM');

/** One month of consumption: total, per plug, per day */
export function EnergyReport({ home }: { home: HomeMonitorDTO }) {
  const [month, setMonth] = useState(currentMonth);
  const { data: energy, isLoading, error } = useHomeEnergy(month);
  const update = useUpdateHomeMonitor();
  const isCurrent = month === currentMonth();
  const canGoBack = Boolean(energy?.firstMonth && month > energy.firstMonth);

  return (
    <section className="card space-y-4" aria-labelledby="energy-report">
      <div className="flex items-center justify-between gap-2">
        <h3 id="energy-report" className="font-semibold text-slate-900">Consumi</h3>
        <div className="flex items-center">
          <button
            type="button"
            disabled={!canGoBack}
            onClick={() => setMonth(moveMonth(month, -1))}
            className="rounded-lg p-2.5 text-slate-500 hover:bg-slate-100 disabled:opacity-30"
            aria-label="Mese precedente"
          >
            <ChevronLeft className="w-4 h-4" />
          </button>
          <span className="min-w-28 text-center text-sm font-medium capitalize text-slate-700">{monthLabel(month)}</span>
          <button
            type="button"
            disabled={isCurrent}
            onClick={() => setMonth(moveMonth(month, 1))}
            className="rounded-lg p-2.5 text-slate-500 hover:bg-slate-100 disabled:opacity-30"
            aria-label="Mese successivo"
          >
            <ChevronRight className="w-4 h-4" />
          </button>
        </div>
      </div>

      {isLoading && <Loader2 className="mx-auto my-6 w-5 h-5 animate-spin text-slate-400" />}
      {error && !energy && <p className="text-sm text-red-600">{error.message}</p>}
      {energy && (
        <>
          <div>
            <p className="text-3xl font-bold text-slate-900">{formatEuro(energy.totalCost)}</p>
            <p className="text-sm text-slate-500">
              {formatKwh(energy.totalKwh)}
              {isCurrent && ' finora'}
              {energy.previousKwh > 0 && ` · ${monthLabel(moveMonth(month, -1)).split(' ')[0]}: ${formatEuro(energy.previousCost)}`}
            </p>
          </div>
          <ul className="grid gap-x-8 gap-y-2 sm:grid-cols-2">
            {energy.plugs.map((plug) => (
              <li key={plug.role} className="flex items-center gap-2 text-sm">
                <span className="h-3 w-3 shrink-0 rounded-sm" style={{ backgroundColor: COLORS[plug.role] }} aria-hidden />
                <span className="flex-1 text-slate-700">{HOME_PLUG_NAMES[plug.role]}</span>
                <span className="font-semibold text-slate-900">{formatEuro(plug.cost)}</span>
                <span className="w-20 text-right text-xs text-slate-500">{formatKwh(plug.kwh)}</span>
              </li>
            ))}
          </ul>
          {energy.totalKwh > 0 ? (
            <DailyBars energy={energy} />
          ) : (
            <p className="rounded-xl bg-slate-50 px-4 py-5 text-center text-sm text-slate-500">
              Ancora nessun consumo misurato. Attacca il frigo o il router alla Shelly per vederlo qui.
            </p>
          )}
        </>
      )}

      <div className="border-t border-slate-100 pt-2">
        <PriceField price={home.kwhPrice} isSaving={update.isPending} onSave={(kwhPrice) => update.mutate({ kwhPrice })} />
        <Toggle
          label="Report mensile per email"
          hint="Il primo del mese, con consumi e interruzioni del mese prima."
          checked={home.monthlyReport}
          disabled={update.isPending}
          onChange={(monthlyReport) => update.mutate({ monthlyReport })}
        />
        {update.error && <p className="text-sm text-red-600">{update.error.message}</p>}
      </div>
    </section>
  );
}

function DailyBars({ energy }: { energy: HomeEnergyDTO }) {
  const data = energy.days.map((day, i) => ({
    day,
    ...Object.fromEntries(energy.plugs.map((p) => [p.role, p.dailyKwh[i]])),
  }));
  // Recharts draws in order: the last plug with something to show carries the rounded end
  const used = energy.plugs.filter((p) => p.kwh > 0);
  return (
    <figure>
      <div className="h-44" aria-hidden>
        <ResponsiveContainer width="100%" height="100%">
          <BarChart data={data} margin={{ top: 4, right: 0, bottom: 0, left: -8 }} barCategoryGap="20%">
            <CartesianGrid vertical={false} stroke="#e2e8f0" />
            <XAxis
              dataKey="day"
              tickFormatter={(day: string) => String(Number(day.slice(8)))}
              tick={{ fontSize: 11, fill: '#64748b' }}
              tickLine={false}
              axisLine={{ stroke: '#cbd5e1' }}
              interval="preserveStartEnd"
              minTickGap={14}
            />
            <YAxis
              tick={{ fontSize: 11, fill: '#64748b' }}
              tickFormatter={(value: number) => value.toLocaleString('it-IT')}
              tickLine={false}
              axisLine={false}
              width={44}
              tickCount={4}
            />
            <Tooltip cursor={{ fill: '#f1f5f9' }} content={<DayTooltip price={energy.kwhPrice} />} />
            {used.map((plug, i) => (
              <Bar
                key={plug.role}
                dataKey={plug.role}
                stackId="kwh"
                fill={COLORS[plug.role]}
                stroke="#ffffff"
                strokeWidth={1}
                radius={i === used.length - 1 ? [4, 4, 0, 0] : 0}
                maxBarSize={22}
                isAnimationActive={false}
              />
            ))}
          </BarChart>
        </ResponsiveContainer>
      </div>
      <figcaption className="mt-1 text-xs text-slate-500">kWh al giorno</figcaption>
      <details className="mt-1 text-xs text-slate-600">
        <summary className="cursor-pointer font-medium text-blue-600">Vedi i numeri giorno per giorno</summary>
        <table className="mt-2 w-full">
          <thead>
            <tr className="text-left text-slate-500">
              <th className="py-1 font-medium">Giorno</th>
              {energy.plugs.map((p) => (
                <th key={p.role} className="py-1 text-right font-medium">{HOME_PLUG_NAMES[p.role]}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {energy.days.map((day, i) =>
              energy.plugs.some((p) => p.dailyKwh[i] > 0) ? (
                <tr key={day} className="border-t border-slate-100">
                  <td className="py-1">{format(parseISO(day), 'EEE d', { locale: it })}</td>
                  {energy.plugs.map((p) => (
                    <td key={p.role} className="py-1 text-right tabular-nums">{formatKwh(p.dailyKwh[i])}</td>
                  ))}
                </tr>
              ) : null
            )}
          </tbody>
        </table>
      </details>
    </figure>
  );
}

function DayTooltip({
  active,
  payload,
  label,
  price,
}: {
  active?: boolean;
  payload?: { dataKey?: string | number; value?: number }[];
  label?: string;
  price: number;
}) {
  if (!active || !payload?.length || !label) return null;
  return (
    <div className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs shadow-lg">
      <p className="mb-1 font-medium text-slate-900">{format(parseISO(label), 'EEEE d MMMM', { locale: it })}</p>
      {payload.map((item) => {
        const role = item.dataKey as HomeDeviceRole;
        return (
          <p key={role} className="flex items-center gap-1.5 text-slate-600">
            <span className="h-2 w-2 rounded-sm" style={{ backgroundColor: COLORS[role] }} />
            {HOME_PLUG_NAMES[role]}: {formatKwh(item.value ?? 0)}, {formatEuro((item.value ?? 0) * price)}
          </p>
        );
      })}
    </div>
  );
}

function PriceField({ price, isSaving, onSave }: { price: number; isSaving: boolean; onSave: (price: number) => void }) {
  const show = (value: number) => value.toLocaleString('it-IT', { maximumFractionDigits: 4 });
  const [text, setText] = useState<string | null>(null);
  const value = Number((text ?? '').replace(',', '.'));
  const isValid = text === null || (value >= 0.01 && value <= 2);
  const commit = () => {
    if (text !== null && isValid && value !== price) onSave(value);
    if (isValid) setText(null);
  };
  return (
    <div className="py-1.5">
      <label className="flex min-h-11 items-center justify-between gap-3">
        <span>
          <span className="block text-sm text-slate-800">Prezzo della corrente</span>
          <span className="block text-xs text-slate-500">€ per kWh, lo trovi in bolletta. Serve per stimare i costi.</span>
        </span>
        <input
          className="input w-24 shrink-0 text-right"
          inputMode="decimal"
          value={text ?? show(price)}
          disabled={isSaving}
          aria-invalid={!isValid}
          onChange={(e) => setText(e.target.value)}
          onBlur={commit}
          onKeyDown={(e) => e.key === 'Enter' && e.currentTarget.blur()}
        />
      </label>
      {!isValid && <p className="text-right text-xs text-red-600">Scrivi un prezzo tra 0,01 e 2 €.</p>}
    </div>
  );
}
