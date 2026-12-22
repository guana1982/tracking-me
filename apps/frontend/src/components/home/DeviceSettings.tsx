import { useState } from 'react';
import { Check, ChevronRight, Copy, Plug } from 'lucide-react';
import type { HomeDeviceDTO, HomeDeviceRole, HomeMonitorDTO } from '@budget/shared';
import { cn } from '../../lib/utils';
import { Sheet } from '../kitchen/Sheet';
import { formatMinutes, minutesSince } from './homeFormat';

const DEVICES: Record<HomeDeviceRole, { title: string; place: string; where: string }> = {
  POWER: {
    title: 'Presa del frigo',
    place: 'Nel muro, vicino al frigo',
    where: 'Mettila in una presa a muro sulla stessa linea del frigo, senza attaccarci niente. Se si spegne, manca la corrente.',
  },
  INTERNET: {
    title: 'Presa del router',
    place: 'Nel gruppo di continuità, con il router',
    where: 'Mettila nel gruppo di continuità insieme al router. Resta accesa anche senza corrente, e così mi avvisa.',
  },
};

export function DeviceSettings({ home }: { home: HomeMonitorDTO }) {
  const [openRole, setOpenRole] = useState<HomeDeviceRole | null>(null);
  const open = home.devices.find((d) => d.role === openRole);
  const connected = home.devices.filter((d) => d.lastSeenAt).length;

  return (
    <section className={cn('card space-y-3', !home.isSetUp && 'border-blue-200 ring-1 ring-blue-100')} aria-labelledby="home-devices">
      <div>
        <h3 id="home-devices" className="font-semibold text-slate-900">{home.isSetUp ? 'Prese' : 'Collega le due prese'}</h3>
        <p className="text-xs text-slate-500">
          {home.isSetUp ? 'Ognuna manda un segnale al minuto.' : `${connected} di 2 collegate. Tocca una presa per le istruzioni.`}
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
                <span className="block text-sm font-medium text-slate-900">{DEVICES[device.role].title}</span>
                <DeviceSignal device={device} />
              </span>
              <ChevronRight className="w-4 h-4 shrink-0 text-slate-300" />
            </button>
          </li>
        ))}
      </ul>
      {open && <DeviceSheet device={open} onClose={() => setOpenRole(null)} />}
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

function DeviceSheet({ device, onClose }: { device: HomeDeviceDTO; onClose: () => void }) {
  const { title, place, where } = DEVICES[device.role];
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
          <Step n={2}>Aggiungila all’app Shelly e collegala al Wi-Fi di casa.</Step>
          <Step n={3}>
            Nell’app apri la presa, vai in <strong>Scripts</strong> e crea un nuovo script.
          </Step>
          <Step n={4}>
            Incolla questo testo e salva:
            <pre className="mt-2 max-h-36 overflow-auto rounded-xl bg-slate-900 p-3 text-[11px] leading-relaxed text-slate-100">{device.script}</pre>
            <button type="button" onClick={copy} className="btn btn-secondary mt-2 w-full gap-2">
              {copied === 'ok' ? <Check className="w-4 h-4 text-emerald-600" /> : <Copy className="w-4 h-4" />}
              {copied === 'ok' ? 'Copiato' : 'Copia lo script'}
            </button>
            {copied === 'failed' && <span className="mt-1 block text-xs text-red-600">Copia non riuscita: seleziona il testo a mano.</span>}
          </Step>
          <Step n={5}>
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
