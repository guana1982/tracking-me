import { useState } from 'react';
import { Check, ChevronRight, Copy, Plug } from 'lucide-react';
import { HOME_PLUG_NAMES, type HomeDeviceDTO, type HomeDeviceRole, type HomeMonitorDTO } from '@budget/shared';
import { useUpdateHomeMonitor } from '../../hooks/useHomeMonitorQueries';
import { cn } from '../../lib/utils';
import { Sheet } from '../kitchen/Sheet';
import { Toggle } from './AlertSettings';
import { formatMinutes, minutesSince } from './homeFormat';

function placement(role: HomeDeviceRole, hasUps: boolean): { place: string; where: React.ReactNode } {
  if (role === 'POWER') {
    return {
      place: 'Vicino al frigo',
      where: (
        <>
          Mettila in una presa a muro <strong>sulla stessa linea del frigo</strong>: se si spegne, lì manca la corrente. Se vuoi vedere
          quanto consuma, puoi attaccare il frigo alla Shelly.
        </>
      ),
    };
  }
  return hasUps
    ? {
        place: 'Nel gruppo di continuità, con il router',
        where: 'Mettila nel gruppo di continuità insieme al router. Resta accesa anche senza corrente, e così mi avvisa.',
      }
    : {
        place: 'Vicino al router',
        where:
          'Mettila in una presa a muro vicino al router. Se vuoi vederne i consumi, puoi attaccare il router alla Shelly. Quando avrai il gruppo di continuità, spostala lì.',
      };
}

export function DeviceSettings({ home }: { home: HomeMonitorDTO }) {
  const update = useUpdateHomeMonitor();
  const [openRole, setOpenRole] = useState<HomeDeviceRole | null>(null);
  const open = home.devices.find((d) => d.role === openRole);
  const connected = home.devices.filter((d) => d.lastSeenAt).length;

  return (
    <section className={cn('card space-y-3', !home.isSetUp && 'border-blue-200 ring-1 ring-blue-100')} aria-labelledby="home-devices">
      <div>
        <h3 id="home-devices" className="font-semibold text-slate-900">{home.isSetUp ? 'Collegamento delle prese' : 'Collega le due prese'}</h3>
        <p className="text-xs text-slate-500">
          {home.isSetUp ? 'Ognuna manda un segnale più volte al minuto.' : `${connected} di 2 collegate. Tocca una presa per le istruzioni.`}
        </p>
      </div>
      <ul className="space-y-2">
        {home.devices.map((device) => (
          <li key={device.role}>
            <button
              type="button"
              onClick={() => setOpenRole(device.role)}
              className="flex w-full items-center gap-3 rounded-xl bg-slate-50 px-3 py-2.5 text-left transition-colors hover:bg-slate-100"
            >
              <Plug className="w-4 h-4 shrink-0 text-slate-500" />
              <span className="min-w-0 flex-1">
                <span className="block text-sm font-medium text-slate-900">{HOME_PLUG_NAMES[device.role]}</span>
                <DeviceSignal device={device} />
              </span>
              <ChevronRight className="w-4 h-4 shrink-0 text-slate-300" />
            </button>
          </li>
        ))}
      </ul>
      <div className="border-t border-slate-100 pt-2">
        <Toggle
          label="Ho il gruppo di continuità"
          hint={
            home.hasUps
              ? 'Il router resta acceso: riconosco se manca la corrente o solo internet.'
              : 'Senza, un blackout spegne tutte e due le prese: ti avviso, ma non so dirti se manca la corrente o solo internet.'
          }
          checked={home.hasUps}
          disabled={update.isPending}
          onChange={(hasUps) => update.mutate({ hasUps })}
        />
        {update.error && <p className="text-sm text-red-600">{update.error.message}</p>}
      </div>
      {open && <DeviceSheet device={open} hasUps={home.hasUps} onClose={() => setOpenRole(null)} />}
    </section>
  );
}

function DeviceSignal({ device }: { device: HomeDeviceDTO }) {
  const text = !device.lastSeenAt
    ? 'Da collegare'
    : device.online
      ? 'Attiva'
      : `Nessun segnale da ${formatMinutes(minutesSince(device.lastSeenAt))}`;
  return (
    <span className="flex items-center gap-1.5 text-xs text-slate-500">
      <span
        className={cn('h-2 w-2 shrink-0 rounded-full', !device.lastSeenAt ? 'bg-slate-300' : device.online ? 'bg-emerald-500' : 'bg-red-500')}
      />
      {text}
    </span>
  );
}

function DeviceSheet({ device, hasUps, onClose }: { device: HomeDeviceDTO; hasUps: boolean; onClose: () => void }) {
  const title = HOME_PLUG_NAMES[device.role];
  const { place, where } = placement(device.role, hasUps);
  const [copied, setCopied] = useState<'ok' | 'failed' | null>(null);

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(device.script);
      setCopied('ok');
    } catch {
      setCopied('failed');
    }
  };

  return (
    <Sheet isOpen onClose={onClose} title={title} subtitle={place} icon={<Plug className="w-5 h-5" />}>
      <div className="space-y-4">
        <div className={cn('rounded-xl px-3 py-2.5', device.online ? 'bg-emerald-50' : 'bg-slate-50')} role="status">
          <DeviceSignal device={device} />
          {!device.lastSeenAt && (
            <p className="mt-1 text-xs text-slate-500">Questa finestra si aggiorna da sola quando arriva il primo segnale.</p>
          )}
        </div>
        <ol className="space-y-3 text-sm text-slate-700">
          <Step n={1}>{where}</Step>
          <Step n={2}>
            Aggiungila all’app <strong>Shelly Smart Control</strong> e collegala al Wi-Fi di casa a <strong>2,4 GHz</strong>: la rete a 5 GHz
            non la vede. Non serve il codice QR di Matter sulla confezione.
          </Step>
          <Step n={3}>
            Controlla che <strong>Matter sia spento</strong> nelle impostazioni della presa: se è acceso, gli script non funzionano. Nella pagina
            web della presa è in Settings, Integrations, Matter.
          </Step>
          <Step n={4}>
            Nell’app apri la presa, vai in <strong>Scripts</strong> e crea un nuovo script.
          </Step>
          <Step n={5}>
            Incolla questo testo e salva:
            <pre className="mt-2 max-h-36 overflow-auto rounded-xl bg-slate-900 p-3 text-[11px] leading-relaxed text-slate-100">{device.script}</pre>
            <button type="button" onClick={copy} className="btn btn-secondary mt-2 w-full gap-2">
              {copied === 'ok' ? <Check className="w-4 h-4 text-emerald-600" /> : <Copy className="w-4 h-4" />}
              {copied === 'ok' ? 'Copiato' : 'Copia lo script'}
            </button>
            {copied === 'failed' && <span className="mt-1 block text-xs text-red-600">Copia non riuscita: seleziona il testo a mano.</span>}
          </Step>
          <Step n={6}>
            Avvia lo script e attiva l’<strong>avvio automatico</strong> (Run on startup): così riparte da solo quando torna la corrente.
          </Step>
        </ol>
        <p className="text-xs text-slate-500">
          Lo script contiene un indirizzo segreto solo di questa presa: non usarlo sull’altra e non condividerlo.
        </p>
      </div>
    </Sheet>
  );
}

function Step({ n, children }: { n: number; children: React.ReactNode }) {
  return (
    <li className="flex gap-3">
      <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-slate-900 text-xs font-semibold text-white">{n}</span>
      <div className="min-w-0 flex-1 pt-0.5">{children}</div>
    </li>
  );
}
