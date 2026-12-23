import { useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  Check,
  CloudOff,
  Copy,
  Droplets,
  ExternalLink,
  Fan,
  Flame,
  Link2,
  Loader2,
  Minus,
  Plus,
  Power,
  RefreshCw,
  Snowflake,
  Sparkles,
  Wind,
  Zap,
} from 'lucide-react';
import { DAIKIN_POLL_MINUTES, type DaikinMode, type DaikinStateDTO, type DaikinUnitDTO } from '@budget/shared';
import { useConnectDaikin, useRefreshDaikin, useUpdateDaikinUnit } from '../../hooks/useDaikinQueries';
import { cn } from '../../lib/utils';
import { formatMinutes, minutesSince } from './homeFormat';

export const MODE_INFO: Record<DaikinMode, { label: string; icon: typeof Snowflake; on: string }> = {
  cooling: { label: 'Freddo', icon: Snowflake, on: 'bg-sky-500 text-white' },
  heating: { label: 'Caldo', icon: Flame, on: 'bg-orange-500 text-white' },
  auto: { label: 'Auto', icon: Sparkles, on: 'bg-violet-500 text-white' },
  dry: { label: 'Deumidifica', icon: Droplets, on: 'bg-teal-500 text-white' },
  fanOnly: { label: 'Ventola', icon: Fan, on: 'bg-slate-600 text-white' },
};
const MODE_ORDER: DaikinMode[] = ['cooling', 'heating', 'auto', 'dry', 'fanOnly'];

const temp = (value: number | null, digits = 1) =>
  value === null ? '–' : `${value.toLocaleString('it-IT', { maximumFractionDigits: digits, minimumFractionDigits: 0 })}°`;
const kwh = (value: number) => `${value.toLocaleString('it-IT', { maximumFractionDigits: 1 })} kWh`;
const clock = (iso: string) => new Date(iso).toLocaleTimeString('it-IT', { hour: '2-digit', minute: '2-digit' });

export function AirConditioners({ daikin }: { daikin: DaikinStateDTO }) {
  return (
    <section className="space-y-3" aria-labelledby="daikin-title">
      <Header daikin={daikin} />
      {!daikin.configured ? (
        daikin.role === 'OWNER' && <SetupSteps redirectUri={daikin.redirectUri} />
      ) : !daikin.connected ? (
        daikin.role === 'OWNER' && <ConnectCard />
      ) : (
        <>
          {daikin.needsReconnect &&
            (daikin.role === 'OWNER' ? (
              <ReconnectBanner />
            ) : (
              <Notice tone="amber" icon={CloudOff}>
                Il collegamento a Daikin va rinnovato da chi ti ha condiviso la casa: per ora i dati non si aggiornano.
              </Notice>
            ))}
          {daikin.role === 'GUEST' && !daikin.canControl && (
            <p className="px-1 text-xs text-slate-500">Puoi vedere i condizionatori ma non comandarli.</p>
          )}
          {daikin.lastError && !daikin.needsReconnect && (
            <Notice tone="amber" icon={AlertTriangle}>
              {daikin.lastError}
            </Notice>
          )}
          {daikin.units.length === 0 ? (
            <div className="card text-sm text-slate-600">
              {daikin.lastReadAt
                ? 'Il tuo account Daikin non ha condizionatori collegati al cloud. Controlla nell’app Onecta che siano online.'
                : 'Sto leggendo i condizionatori dal cloud Daikin…'}
            </div>
          ) : (
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              {daikin.units.map((unit) => (
                <UnitCard
                  key={unit.id}
                  unit={unit}
                  blocked={!daikin.canControl || daikin.needsReconnect || daikin.blockedUntil !== null}
                />
              ))}
            </div>
          )}
        </>
      )}
    </section>
  );
}

function Header({ daikin }: { daikin: DaikinStateDTO }) {
  const refresh = useRefreshDaikin();
  const showRefresh = daikin.connected && !daikin.needsReconnect && daikin.canControl;
  const waiting = daikin.canRefreshAt !== null || daikin.blockedUntil !== null;
  return (
    <div className="flex items-end justify-between gap-3 px-1">
      <div className="min-w-0">
        <h2 id="daikin-title" className="text-base font-semibold text-slate-900">
          Condizionatori
        </h2>
        {daikin.connected && (
          <p className="text-xs text-slate-500">
            {daikin.lastReadAt ? `Letti ${formatMinutes(minutesSince(daikin.lastReadAt))} fa` : 'Mai letti'}
            {daikin.nextReadAt && ` · prossima lettura alle ${clock(daikin.nextReadAt)}`}
          </p>
        )}
      </div>
      {showRefresh && (
        <div className="text-right">
          <button
            type="button"
            onClick={() => refresh.mutate(undefined)}
            disabled={refresh.isPending || waiting}
            className="btn btn-secondary min-h-9 gap-1.5 px-3 py-1.5 text-sm"
            title={waiting ? 'Ho appena letto: per non consumare richieste aspetto qualche minuto' : undefined}
          >
            <RefreshCw className={cn('w-4 h-4', refresh.isPending && 'animate-spin')} /> Aggiorna
          </button>
          {refresh.error && <p className="mt-1 max-w-56 text-xs text-red-600">{refresh.error.message}</p>}
        </div>
      )}
    </div>
  );
}

function UnitCard({ unit, blocked }: { unit: DaikinUnitDTO; blocked: boolean }) {
  const update = useUpdateDaikinUnit();
  const on = unit.power === 'on';
  const disabled = blocked || !unit.online || update.isPending;
  const accent = on && unit.mode ? MODE_INFO[unit.mode] : null;
  const modes = MODE_ORDER.filter((m) => unit.modes.includes(m));

  return (
    <article
      className={cn(
        'card flex flex-col gap-3 transition-colors',
        on ? 'border-sky-200 bg-gradient-to-br from-white to-sky-50/60' : '',
        !unit.online && 'opacity-80'
      )}
      aria-label={unit.name}
    >
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <h3 className="truncate font-semibold text-slate-900">{unit.name}</h3>
          <p className="truncate text-xs text-slate-500">
            {!unit.online
              ? 'Non collegato a internet'
              : on
                ? [accent?.label, unit.onSince && `acceso da ${formatMinutes(minutesSince(unit.onSince))}`]
                    .filter(Boolean)
                    .join(' · ')
                : 'Spento'}
          </p>
        </div>
        <button
          type="button"
          role="switch"
          aria-checked={on}
          aria-label={on ? `Spegni ${unit.name}` : `Accendi ${unit.name}`}
          disabled={disabled || !unit.canPower}
          onClick={() => update.mutate({ id: unit.id, data: { power: on ? 'off' : 'on' } })}
          className={cn(
            'flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl shadow-sm transition-colors disabled:opacity-50',
            on ? 'bg-emerald-500 text-white hover:bg-emerald-600' : 'bg-slate-100 text-slate-500 hover:bg-slate-200'
          )}
        >
          {update.isPending && update.variables?.data.power ? (
            <Loader2 className="w-5 h-5 animate-spin" />
          ) : (
            <Power className="w-5 h-5" />
          )}
        </button>
      </div>

      <div className="flex items-end justify-between gap-3">
        <div>
          <p className="text-xs text-slate-500">In stanza</p>
          <p className="text-3xl font-bold tabular-nums text-slate-900">{temp(unit.roomTemperature)}</p>
          <p className="text-xs text-slate-500">
            {[
              unit.outdoorTemperature !== null && `Fuori ${temp(unit.outdoorTemperature, 0)}`,
              unit.roomHumidity !== null && `Umidità ${Math.round(unit.roomHumidity)}%`,
            ]
              .filter(Boolean)
              .join(' · ') || '\u00a0'}
          </p>
        </div>
        {unit.setpoint && (
          <SetpointControl
            key={`${unit.id}-${unit.mode}`}
            unit={unit}
            disabled={disabled}
            onSet={(temperature) => update.mutate({ id: unit.id, data: { temperature } })}
          />
        )}
      </div>

      {modes.length > 1 && (
        <div className="flex flex-wrap gap-1.5" role="radiogroup" aria-label={`Modalità di ${unit.name}`}>
          {modes.map((m) => {
            const info = MODE_INFO[m];
            const Icon = info.icon;
            const active = unit.mode === m;
            return (
              <button
                key={m}
                type="button"
                role="radio"
                aria-checked={active}
                disabled={disabled || !unit.canMode}
                onClick={() => !active && update.mutate({ id: unit.id, data: { mode: m } })}
                className={cn(
                  'inline-flex min-h-9 items-center gap-1 rounded-full px-3 text-xs font-medium transition-colors disabled:opacity-50',
                  active ? (on ? info.on : 'bg-slate-700 text-white') : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                )}
              >
                <Icon className="w-3.5 h-3.5" /> {info.label}
              </button>
            );
          })}
        </div>
      )}

      {(unit.inError || update.error) && (
        <p className="flex items-start gap-1.5 text-xs text-red-600">
          <AlertTriangle className="mt-0.5 w-3.5 h-3.5 shrink-0" />
          {update.error
            ? update.error.message
            : `Il condizionatore segnala un errore${unit.errorCode ? ` (codice ${unit.errorCode})` : ''}. Controlla l’app Onecta.`}
        </p>
      )}

      {unit.energy && (
        <div className="flex items-center gap-3 border-t border-slate-100 pt-2.5 text-xs text-slate-500">
          <Zap className="w-3.5 h-3.5 shrink-0 text-slate-400" />
          <span>
            Oggi <strong className="font-semibold text-slate-700">{kwh(unit.energy.todayKwh)}</strong>
          </span>
          <span>Ieri {kwh(unit.energy.yesterdayKwh)}</span>
          <span className="ml-auto">Mese {kwh(unit.energy.monthKwh)}</span>
        </div>
      )}
    </article>
  );
}

/**
 * Each change costs one of the day's calls, so taps are gathered: the target is
 * sent once the buttons have been left alone for a moment.
 */
function SetpointControl({
  unit,
  disabled,
  onSet,
}: {
  unit: DaikinUnitDTO;
  disabled: boolean;
  onSet: (temperature: number) => void;
}) {
  const sp = unit.setpoint!;
  const [draft, setDraft] = useState<number | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout>>();
  const shown = draft ?? sp.value;

  useEffect(() => () => clearTimeout(timer.current), []);
  // The server confirmed (or changed) the value: drop the draft
  useEffect(() => setDraft(null), [sp.value]);

  const nudge = (direction: 1 | -1) => {
    const next = Math.round(Math.min(sp.max, Math.max(sp.min, shown + direction * sp.step)) * 10) / 10;
    setDraft(next);
    clearTimeout(timer.current);
    timer.current = setTimeout(() => {
      if (next !== sp.value) onSet(next);
      else setDraft(null);
    }, 1200);
  };

  return (
    <div className="text-right">
      <p className="text-xs text-slate-500">Impostata</p>
      <div className="mt-0.5 flex items-center gap-1">
        <button
          type="button"
          onClick={() => nudge(-1)}
          disabled={disabled || shown <= sp.min}
          className="flex h-10 w-10 items-center justify-center rounded-xl bg-white text-slate-700 shadow-sm ring-1 ring-slate-200 hover:bg-slate-50 disabled:opacity-40"
          aria-label={`Abbassa la temperatura di ${unit.name}`}
        >
          <Minus className="w-4 h-4" />
        </button>
        <output
          className={cn('w-16 text-center text-xl font-bold tabular-nums', draft !== null ? 'text-sky-600' : 'text-slate-900')}
          aria-live="polite"
        >
          {temp(shown)}
        </output>
        <button
          type="button"
          onClick={() => nudge(1)}
          disabled={disabled || shown >= sp.max}
          className="flex h-10 w-10 items-center justify-center rounded-xl bg-white text-slate-700 shadow-sm ring-1 ring-slate-200 hover:bg-slate-50 disabled:opacity-40"
          aria-label={`Alza la temperatura di ${unit.name}`}
        >
          <Plus className="w-4 h-4" />
        </button>
      </div>
    </div>
  );
}

function ConnectButton({ label }: { label: string }) {
  const connect = useConnectDaikin();
  return (
    <div>
      <button
        type="button"
        onClick={() => connect.mutate()}
        disabled={connect.isPending}
        className="btn btn-primary min-h-11 gap-2"
      >
        {connect.isPending ? <Loader2 className="w-4 h-4 animate-spin" /> : <Link2 className="w-4 h-4" />}
        {label}
      </button>
      {connect.error && <p className="mt-1.5 text-xs text-red-600">{connect.error.message}</p>}
    </div>
  );
}

function ConnectCard() {
  return (
    <div className="card flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
      <div className="flex items-start gap-3">
        <div className="shrink-0 rounded-2xl bg-sky-100 p-2.5 text-sky-600">
          <Wind className="w-6 h-6" />
        </div>
        <div>
          <p className="font-medium text-slate-900">Collega il tuo account Daikin</p>
          <p className="text-sm text-slate-600">
            Entri con le credenziali dell’app Onecta e autorizzi Tracking Me. Poi vedi e comandi i condizionatori da qui.
          </p>
        </div>
      </div>
      <ConnectButton label="Collega Daikin" />
    </div>
  );
}

function ReconnectBanner() {
  return (
    <div className="flex flex-col gap-3 rounded-2xl border border-amber-200 bg-amber-50 p-4 sm:flex-row sm:items-center sm:justify-between">
      <p className="flex items-start gap-2 text-sm text-amber-900">
        <CloudOff className="mt-0.5 w-4 h-4 shrink-0" />
        Daikin non accetta più l’accesso salvato, quindi non leggo più i condizionatori. Ricollega l’account.
      </p>
      <ConnectButton label="Ricollega" />
    </div>
  );
}

function SetupSteps({ redirectUri }: { redirectUri: string }) {
  const [copied, setCopied] = useState(false);
  const copy = async () => {
    await navigator.clipboard.writeText(redirectUri);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };
  return (
    <div className="card space-y-3 text-sm text-slate-700">
      <div className="flex items-start gap-3">
        <div className="shrink-0 rounded-2xl bg-sky-100 p-2.5 text-sky-600">
          <Wind className="w-6 h-6" />
        </div>
        <div>
          <p className="font-medium text-slate-900">Per vedere i condizionatori serve un accesso sviluppatore Daikin</p>
          <p className="text-slate-600">È gratuito e si fa una volta sola.</p>
        </div>
      </div>
      <ol className="list-decimal space-y-2 pl-5">
        <li>
          Entra nel{' '}
          <a
            href="https://developer.cloud.daikineurope.com"
            target="_blank"
            rel="noreferrer"
            className="inline-flex items-center gap-0.5 font-medium text-blue-600 hover:underline"
          >
            portale sviluppatori Daikin <ExternalLink className="w-3 h-3" />
          </a>{' '}
          con lo stesso account dell’app Onecta.
        </li>
        <li>
          In <strong>My Apps</strong> crea una nuova app e come <strong>Redirect URI</strong> incolla questo indirizzo:
          <div className="mt-1.5 flex items-center gap-1 rounded-xl bg-slate-50 py-1 pl-3 pr-1">
            <code className="min-w-0 flex-1 truncate text-xs text-slate-800">{redirectUri}</code>
            <button
              type="button"
              onClick={copy}
              className="rounded-lg p-2 text-slate-500 hover:bg-slate-200"
              aria-label="Copia l’indirizzo"
            >
              {copied ? <Check className="w-4 h-4 text-emerald-600" /> : <Copy className="w-4 h-4" />}
            </button>
          </div>
        </li>
        <li>
          Copia <strong>Client ID</strong> e <strong>Client Secret</strong> nelle variabili del backend su Railway, come{' '}
          <code className="text-xs">DAIKIN_CLIENT_ID</code> e <code className="text-xs">DAIKIN_CLIENT_SECRET</code>.
        </li>
        <li>Dopo il riavvio del backend qui compare il pulsante per collegare l’account.</li>
      </ol>
      <p className="text-xs text-slate-500">
        Daikin concede 200 richieste al giorno: leggo i condizionatori ogni {DAIKIN_POLL_MINUTES} minuti e tengo il resto
        per i comandi.
      </p>
    </div>
  );
}

export function Notice({
  tone,
  icon: Icon,
  children,
}: {
  tone: 'amber' | 'emerald' | 'red';
  icon: typeof Wind;
  children: React.ReactNode;
}) {
  const tones = {
    amber: 'border-amber-200 bg-amber-50 text-amber-900',
    emerald: 'border-emerald-200 bg-emerald-50 text-emerald-900',
    red: 'border-red-200 bg-red-50 text-red-900',
  };
  return (
    <div className={cn('flex items-start gap-2.5 rounded-xl border px-3 py-2.5 text-sm', tones[tone])} role="status">
      <Icon className="mt-0.5 w-4 h-4 shrink-0" />
      <p>{children}</p>
    </div>
  );
}
