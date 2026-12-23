import { useEffect, useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { AlertTriangle, CheckCircle2, Eye, Loader2, Phone, Users, WifiOff, X } from 'lucide-react';
import type { HomeMonitorDTO, HomeSummaryDTO } from '@budget/shared';
import { AirConditioners } from '../components/home/AirConditioners';
import { DaikinSettings } from '../components/home/DaikinSettings';
import { AlertSettings } from '../components/home/AlertSettings';
import { DeviceSettings } from '../components/home/DeviceSettings';
import { HomeStatus } from '../components/home/HomeStatus';
import { EnergyReport } from '../components/home/EnergyReport';
import { PlugControls } from '../components/home/PlugControls';
import { OutageHistory } from '../components/home/OutageHistory';
import { useDaikin } from '../hooks/useDaikinQueries';
import { HomeIdContext, useHomeMonitor, useHomes } from '../hooks/useHomeMonitorQueries';
import { ApiError } from '../lib/api';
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

const homeLabel = (h: HomeSummaryDTO) =>
  h.role === 'OWNER' ? 'La mia casa' : h.name === 'Casa' ? `Casa di ${h.ownerName}` : `${h.name} · ${h.ownerName}`;
const pillClass = (active: boolean) =>
  cn(
    'inline-flex min-h-9 shrink-0 items-center gap-1.5 rounded-full px-3.5 text-sm font-medium transition-colors',
    active ? 'bg-slate-900 text-white' : 'bg-white text-slate-600 ring-1 ring-slate-200 hover:bg-slate-50'
  );

/**
 * /casa is the viewer's own house, /casa/:homeId one shared with them.
 * Someone with only shared houses lands straight on the first one.
 */
export function HomeMonitor() {
  const { homeId } = useParams();
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const homes = useHomes();
  const own = homes.data?.find((h) => h.role === 'OWNER');
  const shared = homes.data?.filter((h) => h.role === 'GUEST') ?? [];
  const firstShared = shared[0]?.id;
  const stayOnOwn = params.has('mia') || params.has('daikin');
  const jumpToShared = !homeId && !stayOnOwn && firstShared !== undefined && !own?.inUse;

  useEffect(() => {
    if (jumpToShared) navigate(`/casa/${encodeURIComponent(firstShared!)}`, { replace: true });
  }, [jumpToShared, firstShared, navigate]);

  // Waiting for the list keeps a guest from seeing an empty house of their own first
  const deciding = !homeId && !stayOnOwn && homes.isLoading;
  const viewId = homeId && homeId !== own?.id ? homeId : undefined;

  return (
    <div className="sm:ml-44 md:ml-48 lg:ml-52 2xl:ml-56 pb-28 sm:pb-12">
      <div className="mx-auto max-w-5xl">
        {shared.length > 0 && (
          <nav className="mb-3 flex gap-1.5 overflow-x-auto pb-1" aria-label="Case">
            <Link to="/casa?mia" aria-current={!viewId ? 'page' : undefined} className={pillClass(!viewId)}>
              La mia casa
            </Link>
            {shared.map((h) => (
              <Link
                key={h.id}
                to={`/casa/${encodeURIComponent(h.id)}`}
                aria-current={h.id === viewId ? 'page' : undefined}
                className={pillClass(h.id === viewId)}
              >
                <Users className="w-3.5 h-3.5" />
                {homeLabel(h)}
              </Link>
            ))}
          </nav>
        )}
        {deciding || jumpToShared ? (
          <div className="flex justify-center py-16">
            <Loader2 className="w-6 h-6 animate-spin text-slate-400" />
          </div>
        ) : (
          <HomeIdContext.Provider value={viewId}>
            <HomeView key={viewId ?? 'own'} />
          </HomeIdContext.Provider>
        )}
      </div>
    </div>
  );
}

function HomeView() {
  const { data: home, isLoading, error } = useHomeMonitor();
  const { data: daikin } = useDaikin();
  const [daikinReturn, dismissReturn] = useDaikinReturn();

  // Also when it was open while the owner took the access away
  if (error instanceof ApiError && error.code === 'NOT_FOUND') {
    return (
      <div className="card mx-auto mt-6 max-w-md text-center">
        <p className="font-medium text-slate-900">Non hai accesso a questa casa</p>
        <p className="mt-1 text-sm text-slate-600">
          Chi te l’aveva condivisa potrebbe aver tolto l’accesso, oppure sei entrato con un altro account Google.
        </p>
        <Link to="/casa?mia" className="btn btn-secondary mt-4 inline-flex">
          Vai alla tua pagina Casa
        </Link>
      </div>
    );
  }

  return (
    <>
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
      {home?.role === 'GUEST' && (
        <div className="grid grid-cols-1 items-start gap-3 lg:grid-cols-[minmax(0,1fr)_20rem] lg:gap-4">
          <div className="space-y-3 lg:space-y-4">
            <HomeStatus home={home} />
            {daikin?.connected && <AirConditioners daikin={daikin} />}
            <OutageHistory monitoringSince={home.monitoringSince} readOnly />
          </div>
          <div className="space-y-3 lg:space-y-4">
            <GuestCard home={home} hasAirConditioners={Boolean(daikin?.connected && daikin.units.length > 0)} />
          </div>
        </div>
      )}
      {home?.role === 'OWNER' && (
        <div className="grid grid-cols-1 items-start gap-3 lg:grid-cols-[minmax(0,1fr)_20rem] lg:gap-4">
          <div className="space-y-3 lg:space-y-4">
            <HomeStatus home={home} />
            {daikin && <AirConditioners daikin={daikin} />}
            {!home.isSetUp && <DeviceSettings home={home} />}
            {home.devices.some((d) => d.isOn !== null) && (
              <>
                <PlugControls devices={home.devices} />
                <EnergyReport home={home} />
              </>
            )}
            <OutageHistory monitoringSince={home.monitoringSince} />
          </div>
          <div className="space-y-3 lg:space-y-4">
            <AlertSettings home={home} hasAirConditioners={Boolean(daikin?.connected)} />
            {daikin?.connected && <DaikinSettings daikin={daikin} />}
            {home.isSetUp && <DeviceSettings home={home} />}
          </div>
        </div>
      )}
    </>
  );
}

/** What a guest can do here, and whom to call */
function GuestCard({ home, hasAirConditioners }: { home: HomeMonitorDTO; hasAirConditioners: boolean }) {
  const what = hasAirConditioners
    ? home.canControlAc
      ? 'corrente, internet e storico, e puoi comandare i condizionatori'
      : 'corrente, internet, storico e condizionatori'
    : 'corrente, internet e storico';
  return (
    <section className="card space-y-3" aria-labelledby="guest-card">
      <div className="flex items-start gap-3">
        <div className="shrink-0 rounded-2xl bg-sky-100 p-2.5 text-sky-600">
          <Eye className="w-5 h-5" />
        </div>
        <div className="min-w-0">
          <h3 id="guest-card" className="font-semibold text-slate-900">Condivisa con te</h3>
          <p className="text-sm text-slate-600">
            {home.ownerName} ti fa vedere {home.name === 'Casa' ? 'la sua casa' : `“${home.name}”`}: {what}.
          </p>
        </div>
      </div>
      {home.contacts.length > 0 && (
        <div className="border-t border-slate-100 pt-3">
          <p className="text-sm font-medium text-slate-800">Chi può andare a casa</p>
          <ul className="mt-2 space-y-2">
            {home.contacts.map((c) => (
              <li key={c.id}>
                <a
                  href={`tel:${(c.phone ?? '').replace(/[^\d+]/g, '')}`}
                  className="flex items-center gap-3 rounded-xl bg-slate-50 px-3 py-2 hover:bg-emerald-50"
                >
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-sm font-medium text-slate-900">{c.name}</span>
                    <span className="block truncate text-xs text-slate-500">{c.phone}</span>
                  </span>
                  <Phone className="w-4 h-4 shrink-0 text-emerald-600" />
                </a>
              </li>
            ))}
          </ul>
        </div>
      )}
    </section>
  );
}
