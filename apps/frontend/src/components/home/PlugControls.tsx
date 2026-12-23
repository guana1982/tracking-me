import { Loader2, Lock, Refrigerator, Router } from 'lucide-react';
import { HOME_PLUG_NAMES, type HomeDeviceDTO, type HomeDeviceRole } from '@budget/shared';
import { useHomeEnergy, useProtectPlug, useSwitchPlug } from '../../hooks/useHomeMonitorQueries';
import { cn } from '../../lib/utils';
import { Toggle } from './AlertSettings';
import { currentMonth, formatEuro, formatKwh, formatWatts, todayIndex } from './homeFormat';

const ICONS: Record<HomeDeviceRole, typeof Router> = { POWER: Refrigerator, INTERNET: Router };
const OFF_WARNINGS: Record<HomeDeviceRole, string> = {
  POWER: 'Spegnere la presa del frigo? Quello che c’è attaccato resta senza corrente finché non la riaccendi.',
  INTERNET:
    'Spegnere la presa del router? Se il router è attaccato lì, internet si spegne e da qui non potrai più riaccenderlo: servirà premere il pulsante sulla presa.',
};

/** What each plug is doing now, with its switch */
export function PlugControls({ devices }: { devices: HomeDeviceDTO[] }) {
  const { data: energy } = useHomeEnergy(currentMonth());
  const today = energy ? todayIndex(energy) : -1;
  const plugs = devices.filter((d) => d.isOn !== null);
  return (
    <section className="card space-y-3" aria-labelledby="plug-controls">
      <h3 id="plug-controls" className="font-semibold text-slate-900">Prese</h3>
      <ul className={cn('grid gap-3', plugs.length > 1 && 'sm:grid-cols-2')}>
        {plugs.map((plug) => {
          const kwh = energy?.plugs.find((p) => p.role === plug.role)?.dailyKwh[today];
          return <PlugCard key={plug.role} plug={plug} today={kwh === undefined ? null : { kwh, cost: kwh * energy!.kwhPrice }} />;
        })}
      </ul>
    </section>
  );
}

function PlugCard({ plug, today }: { plug: HomeDeviceDTO; today: { kwh: number; cost: number } | null }) {
  const toggle = useSwitchPlug();
  const protect = useProtectPlug();
  const Icon = ICONS[plug.role];
  const name = HOME_PLUG_NAMES[plug.role];
  const isOn = plug.switchingTo ?? plug.isOn ?? false;
  const isBusy = plug.switchingTo !== null || toggle.isPending;
  // Protected means it cannot be switched off; back on is always fine
  const isLocked = plug.alwaysOn && isOn;
  const error = toggle.error ?? protect.error;
  const status = !plug.online
    ? 'Non risponde'
    : isBusy
      ? isOn
        ? 'Si sta accendendo…'
        : 'Si sta spegnendo…'
      : isOn
        ? 'Accesa'
        : 'Spenta';

  return (
    <li className="rounded-2xl bg-slate-50 p-3.5">
      <div className="flex items-center gap-3">
        <span className={cn('shrink-0 rounded-xl p-2', isOn && plug.online ? 'bg-emerald-100 text-emerald-700' : 'bg-slate-200 text-slate-500')}>
          <Icon className="w-5 h-5" />
        </span>
        <span className="min-w-0 flex-1">
          <span className="block truncate text-sm font-medium text-slate-900">{name}</span>
          <span className="block text-xs text-slate-500" role="status">{status}</span>
        </span>
        <button
          type="button"
          role="switch"
          aria-checked={isOn}
          aria-label={isLocked ? `${name}, sempre accesa` : isOn ? `Spegni ${name}` : `Accendi ${name}`}
          disabled={!plug.online || isBusy || isLocked}
          onClick={() => {
            if (isOn && !window.confirm(OFF_WARNINGS[plug.role])) return;
            toggle.mutate({ role: plug.role, on: !isOn });
          }}
          className={cn(
            'relative h-8 w-14 shrink-0 rounded-full transition-colors',
            isOn ? 'bg-emerald-500' : 'bg-slate-300',
            (!plug.online || isLocked) && 'opacity-60'
          )}
        >
          <span
            className={cn(
              'absolute left-1 top-1 flex h-6 w-6 items-center justify-center rounded-full bg-white shadow transition-transform',
              isOn && 'translate-x-6'
            )}
          >
            {isBusy ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin text-slate-500" />
            ) : (
              isLocked && <Lock className="w-3 h-3 text-slate-500" />
            )}
          </span>
        </button>
      </div>
      <dl className="mt-3 grid grid-cols-2 gap-2">
        <div>
          <dt className="text-xs text-slate-500">Adesso</dt>
          <dd className="text-lg font-bold text-slate-900">{plug.powerW === null ? '—' : formatWatts(plug.powerW)}</dd>
        </div>
        <div>
          <dt className="text-xs text-slate-500">Oggi</dt>
          <dd className="text-lg font-bold text-slate-900">{today ? formatEuro(today.cost) : '—'}</dd>
          {today && <dd className="text-xs text-slate-500">{formatKwh(today.kwh)}</dd>}
        </div>
      </dl>
      <div className="mt-2 border-t border-slate-200 pt-1">
        <Toggle
          label="Sempre accesa"
          hint={plug.alwaysOn ? 'Da qui non si può spegnere per sbaglio.' : 'Si può spegnere da qui.'}
          checked={plug.alwaysOn}
          disabled={protect.isPending}
          onChange={(alwaysOn) => protect.mutate({ role: plug.role, alwaysOn })}
        />
      </div>
      {error && <p className="text-xs text-red-600" role="alert">{error.message}</p>}
    </li>
  );
}
