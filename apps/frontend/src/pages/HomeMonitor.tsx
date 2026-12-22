import { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { AlertTriangle, CheckCircle2, Loader2, WifiOff, X } from 'lucide-react';
import { AirConditioners } from '../components/home/AirConditioners';
import { DaikinSettings } from '../components/home/DaikinSettings';
import { AlertSettings } from '../components/home/AlertSettings';
import { DeviceSettings } from '../components/home/DeviceSettings';
import { HomeStatus } from '../components/home/HomeStatus';
import { OutageHistory } from '../components/home/OutageHistory';
import { useDaikin } from '../hooks/useDaikinQueries';
import { useHomeMonitor } from '../hooks/useHomeMonitorQueries';
import { cn } from '../lib/utils';

/** Daikin's sign-in comes back to /casa?daikin=connected|error&motivo=... */
function useDaikinReturn() {
  const [params, setParams] = useSearchParams();
  const [result, setResult] = useState<{ ok: boolean; reason: string | null } | null>(null);
  useEffect(() => {
    const outcome = params.get('daikin');
    if (!outcome) return;
    setResult({ ok: outcome === 'connected', reason: params.get('motivo') });
    const next = new URLSearchParams(params);
    next.delete('daikin');
    next.delete('motivo');
    setParams(next, { replace: true });
  }, [params, setParams]);
  return [result, () => setResult(null)] as const;
}

export function HomeMonitor() {
  const { data: home, isLoading, error } = useHomeMonitor();
  const { data: daikin } = useDaikin();
  const [daikinReturn, dismissReturn] = useDaikinReturn();

  return (
    <div className="sm:ml-44 md:ml-48 lg:ml-52 2xl:ml-56 pb-28 sm:pb-12">
      <div className="mx-auto max-w-5xl">
        {isLoading && (
          <div className="flex justify-center py-16">
            <Loader2 className="w-6 h-6 animate-spin text-slate-400" />
          </div>
        )}
        {/* An old state shown as current could hide a power cut */}
        {error && (
          <div className="card mb-3 flex items-center gap-3 text-sm text-slate-700" role="alert">
            <WifiOff className="w-5 h-5 shrink-0 text-slate-400" />
            <p>
              Non riesco ad aggiornare la pagina{home ? ': quello che vedi potrebbe non essere più attuale' : ''}. {error.message}
            </p>
          </div>
        )}
        {daikinReturn && (
          <div
            className={cn(
              'mb-3 flex items-start gap-2.5 rounded-xl border px-3 py-2.5 text-sm',
              daikinReturn.ok ? 'border-emerald-200 bg-emerald-50 text-emerald-900' : 'border-red-200 bg-red-50 text-red-900'
            )}
            role="status"
          >
            {daikinReturn.ok ? <CheckCircle2 className="mt-0.5 w-4 h-4 shrink-0" /> : <AlertTriangle className="mt-0.5 w-4 h-4 shrink-0" />}
            <p className="flex-1">
              {daikinReturn.ok
                ? 'Account Daikin collegato. Ora vedi i condizionatori qui sotto.'
                : `Non sono riuscito a collegare Daikin${daikinReturn.reason ? `: ${daikinReturn.reason}` : ''}.`}
            </p>
            <button type="button" onClick={dismissReturn} className="-m-1 rounded p-1 opacity-60 hover:opacity-100" aria-label="Chiudi">
              <X className="w-4 h-4" />
            </button>
          </div>
        )}
        {home && (
          <div className="grid grid-cols-1 items-start gap-3 lg:grid-cols-[minmax(0,1fr)_20rem] lg:gap-4">
            <div className="space-y-3 lg:space-y-4">
              <HomeStatus home={home} />
              {daikin && <AirConditioners daikin={daikin} />}
              {!home.isSetUp && <DeviceSettings home={home} />}
              <OutageHistory monitoringSince={home.monitoringSince} />
            </div>
            <div className="space-y-3 lg:space-y-4">
              <AlertSettings home={home} />
              {daikin?.connected && <DaikinSettings daikin={daikin} />}
              {home.isSetUp && <DeviceSettings home={home} />}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
