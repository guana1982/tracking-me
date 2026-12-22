import { Loader2, WifiOff } from 'lucide-react';
import { AlertSettings } from '../components/home/AlertSettings';
import { DeviceSettings } from '../components/home/DeviceSettings';
import { HomeStatus } from '../components/home/HomeStatus';
import { OutageHistory } from '../components/home/OutageHistory';
import { useHomeMonitor } from '../hooks/useHomeMonitorQueries';

export function HomeMonitor() {
  const { data: home, isLoading, error } = useHomeMonitor();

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
        {home && (
          <div className="grid grid-cols-1 items-start gap-3 lg:grid-cols-[minmax(0,1fr)_20rem] lg:gap-4">
            <div className="space-y-3 lg:space-y-4">
              <HomeStatus home={home} />
              {!home.isSetUp && <DeviceSettings home={home} />}
              <OutageHistory monitoringSince={home.monitoringSince} />
            </div>
            <div className="space-y-3 lg:space-y-4">
              <AlertSettings home={home} />
              {home.isSetUp && <DeviceSettings home={home} />}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
