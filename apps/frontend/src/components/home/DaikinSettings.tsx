import { useState } from 'react';
import { Loader2, Unlink } from 'lucide-react';
import { DAIKIN_DEFAULT_LEFT_ON_HOURS, DAIKIN_LEFT_ON_CHOICES, type DaikinStateDTO } from '@budget/shared';
import { useDisconnectDaikin, useUpdateDaikinSettings } from '../../hooks/useDaikinQueries';
import { cn } from '../../lib/utils';
import { Toggle } from './AlertSettings';

/** Right column: the "left on" email, the day's Daikin budget, disconnect */
export function DaikinSettings({ daikin }: { daikin: DaikinStateDTO }) {
  const update = useUpdateDaikinSettings();
  const disconnect = useDisconnectDaikin();
  const [confirming, setConfirming] = useState(false);
  const hours = daikin.leftOnAlertHours;
  const left = daikin.callsLeftToday;

  return (
    <section className="card space-y-4" aria-labelledby="daikin-settings">
      <div>
        <h3 id="daikin-settings" className="font-semibold text-slate-900">
          Condizionatori
        </h3>
        <p className="text-xs text-slate-500">Avviso se uno resta acceso a lungo.</p>
      </div>

      {!daikin.emailConfigured && (
        <p className="rounded-xl bg-amber-50 px-3 py-2 text-sm text-amber-900">
          L’invio delle email non è configurato sul server: per ora l’avviso non parte.
        </p>
      )}

      <div>
        <Toggle
          label="Email se resta acceso"
          hint={`A ${daikin.ownerEmail}`}
          checked={hours !== null}
          disabled={update.isPending}
          onChange={(checked) => update.mutate({ leftOnAlertHours: checked ? DAIKIN_DEFAULT_LEFT_ON_HOURS : null })}
        />
        {hours !== null && (
          <div className="mt-1">
            <p className="text-xs text-slate-500">Dopo quante ore</p>
            <div className="mt-1 flex flex-wrap gap-1.5">
              {DAIKIN_LEFT_ON_CHOICES.map((h) => (
                <button
                  key={h}
                  type="button"
                  disabled={update.isPending}
                  onClick={() => update.mutate({ leftOnAlertHours: h })}
                  aria-pressed={hours === h}
                  className={cn(
                    'min-h-9 min-w-11 rounded-full px-3 text-sm font-medium transition-colors',
                    hours === h ? 'bg-slate-900 text-white' : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                  )}
                >
                  {h} h
                </button>
              ))}
            </div>
          </div>
        )}
      </div>

      <div className="border-t border-slate-100 pt-3">
        <div className="flex items-baseline justify-between text-sm">
          <span className="text-slate-700">Richieste Daikin rimaste</span>
          <span className="font-semibold tabular-nums text-slate-900">
            {left ?? '–'} <span className="font-normal text-slate-500">/ {daikin.dailyLimit}</span>
          </span>
        </div>
        {left !== null && (
          <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-slate-200" aria-hidden>
            <div
              className={cn('h-full rounded-full', left < 30 ? 'bg-amber-500' : 'bg-sky-500')}
              style={{ width: `${Math.min(100, (left / daikin.dailyLimit) * 100)}%` }}
            />
          </div>
        )}
        <p className="mt-1.5 text-xs text-slate-500">
          Nelle ultime 24 ore. Ogni lettura e ogni comando ne usa una.
          {daikin.blockedUntil &&
            ` Daikin ha chiesto di aspettare fino alle ${new Date(daikin.blockedUntil).toLocaleTimeString('it-IT', { hour: '2-digit', minute: '2-digit' })}.`}
        </p>
      </div>

      <div className="border-t border-slate-100 pt-3">
        {confirming ? (
          <div className="space-y-2">
            <p className="text-sm text-slate-700">Scollego l’account Daikin? I condizionatori spariscono da qui, nell’app Onecta non cambia nulla.</p>
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => disconnect.mutate(undefined)}
                disabled={disconnect.isPending}
                className="btn btn-danger min-h-9 gap-1.5 px-3 py-1.5 text-sm"
              >
                {disconnect.isPending && <Loader2 className="w-3.5 h-3.5 animate-spin" />} Scollega
              </button>
              <button type="button" onClick={() => setConfirming(false)} className="btn btn-secondary min-h-9 px-3 py-1.5 text-sm">
                Annulla
              </button>
            </div>
          </div>
        ) : (
          <button
            type="button"
            onClick={() => setConfirming(true)}
            className="inline-flex min-h-9 items-center gap-1.5 text-sm font-medium text-slate-500 hover:text-red-600"
          >
            <Unlink className="w-3.5 h-3.5" /> Scollega account Daikin
          </button>
        )}
      </div>
    </section>
  );
}
