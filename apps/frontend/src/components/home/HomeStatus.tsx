import { AlertTriangle, BellOff, CheckCircle2, HelpCircle, Phone, Plug, Refrigerator, Wifi, WifiOff, Zap, ZapOff } from 'lucide-react';
import { HOME_FRIDGE_SAFE_HOURS, type HomeDeviceRole, type HomeMonitorDTO } from '@budget/shared';
import { cn } from '../../lib/utils';
import { formatMinutes, formatMoment, minutesSince } from './homeFormat';

type Tone = 'ok' | 'power' | 'internet' | 'unknown';

const TONES: Record<Tone, { box: string; icon: string }> = {
  ok: { box: 'border-emerald-200 bg-emerald-50', icon: 'bg-emerald-500 text-white' },
  power: { box: 'border-red-200 bg-red-50', icon: 'bg-red-500 text-white' },
  internet: { box: 'border-amber-200 bg-amber-50', icon: 'bg-amber-500 text-white' },
  unknown: { box: 'border-slate-200 bg-white', icon: 'bg-slate-200 text-slate-600' },
};

function headline(home: HomeMonitorDTO): { tone: Tone; title: string; text: string } {
  const since = (iso: string | null) => (iso ? `da ${formatMinutes(minutesSince(iso))}` : '');
  if (home.power === 'OFF') {
    return {
      tone: 'power',
      title: `Manca la corrente ${since(home.powerSince)}`,
      text:
        home.internet === 'OFFLINE'
          ? 'Ora è giù anche internet. Serve qualcuno che entri in casa e controlli il salvavita.'
          : 'Potrebbe essere scattato il salvavita: chiama qualcuno che entri in casa e lo riarmi.',
    };
  }
  if (home.internet === 'OFFLINE' && !home.hasUps) {
    return {
      tone: 'internet',
      title: `Nessun segnale da casa ${since(home.internetSince)}`,
      text: `Può mancare la corrente oppure solo internet: da qui non posso distinguerlo. Conviene far controllare: il frigo, se resta chiuso, tiene il freddo per circa ${HOME_FRIDGE_SAFE_HOURS} ore.`,
    };
  }
  if (home.internet === 'OFFLINE') {
    return {
      tone: 'internet',
      title: `Internet non risponde ${since(home.internetSince)}`,
      text: 'Finché la linea non torna non posso sapere se c’è corrente. Se dura a lungo, fai controllare il frigorifero.',
    };
  }
  if (home.power === 'ON' && home.internet === 'ONLINE') {
    return { tone: 'ok', title: 'A casa è tutto a posto', text: 'La corrente c’è e internet funziona.' };
  }
  return {
    tone: 'unknown',
    title: home.isSetUp ? 'Sto verificando' : 'In attesa delle prese',
    text: home.isSetUp
      ? 'Ricevo di nuovo i segnali: tra pochi minuti saprò se c’è corrente.'
      : home.role === 'GUEST'
        ? 'Le prese non sono ancora collegate: appena mandano il primo segnale vedrai lo stato di casa.'
        : 'Collega le due prese Shelly qui sotto: appena mandano il primo segnale vedrai lo stato di casa.',
  };
}

export function HomeStatus({ home }: { home: HomeMonitorDTO }) {
  const { tone, title, text } = headline(home);
  const HeadIcon = tone === 'ok' ? CheckCircle2 : tone === 'power' ? ZapOff : tone === 'internet' ? WifiOff : HelpCircle;
  const callable = home.contacts.filter((c) => c.phone);
  const isDown = tone === 'power' || tone === 'internet';
  const isOnline = (role: HomeDeviceRole) => home.devices.some((d) => d.role === role && d.online);
  const upsSilent = home.isSetUp && isOnline('POWER') && !isOnline('INTERNET');

  return (
    <section className="space-y-3" aria-label="Stato di casa">
      <div className={cn('rounded-2xl border p-4 sm:p-5', TONES[tone].box)} role="status">
        <div className="flex items-start gap-3 sm:gap-4">
          <div className={cn('shrink-0 rounded-2xl p-2.5 sm:p-3', TONES[tone].icon)}>
            <HeadIcon className="w-6 h-6 sm:w-7 sm:h-7" />
          </div>
          <div className="min-w-0">
            <h2 className="text-lg sm:text-xl font-bold text-slate-900">{title}</h2>
            <p className="mt-0.5 text-sm text-slate-600">{text}</p>
          </div>
        </div>

        {home.power === 'OFF' && home.powerSince && <FridgeBar since={home.powerSince} />}

        {isDown && callable.length > 0 && (
          <div className="mt-4 flex flex-wrap gap-2">
            {callable.map((c) => (
              <a key={c.id} href={`tel:${c.phone!.replace(/[^\d+]/g, '')}`} className="btn btn-primary min-h-11 gap-2">
                <Phone className="w-4 h-4" /> Chiama {c.name}
              </a>
            ))}
          </div>
        )}
      </div>

      <div className="grid grid-cols-2 gap-3">
        <StateTile
          label="Corrente"
          icon={home.power === 'OFF' ? ZapOff : Zap}
          value={{ ON: 'Presente', OFF: 'Assente', UNKNOWN: 'Sconosciuta' }[home.power]}
          tone={home.power === 'ON' ? 'ok' : home.power === 'OFF' ? 'power' : 'unknown'}
          since={home.powerSince}
        />
        <StateTile
          label="Internet"
          icon={home.internet === 'OFFLINE' ? WifiOff : Wifi}
          value={{ ONLINE: 'Funziona', OFFLINE: 'Assente', UNKNOWN: 'Sconosciuto' }[home.internet]}
          tone={home.internet === 'ONLINE' ? 'ok' : home.internet === 'OFFLINE' ? 'internet' : 'unknown'}
          since={home.internetSince}
        />
      </div>

      {home.alertsPaused && (
        <Hint icon={BellOff}>Gli avvisi sono in pausa: se cade qualcosa non arriva nessuna email.
          {home.role === 'OWNER' && ' Li riattivi in Avvisi.'}</Hint>
      )}
      {upsSilent && (
        <Hint icon={Plug}>
          La presa del router non manda segnali. Controlla che sia attaccata{home.hasUps && ' al gruppo di continuità'} e che lo
          script sia avviato: senza di lei non posso distinguere un blackout da un problema di internet.
        </Hint>
      )}
      {isOnline('POWER') && home.devices.some((d) => d.role === 'POWER' && d.isOn === false) && (
        <Hint icon={Refrigerator}>
          La presa del frigo è spenta: se il frigo è attaccato lì, non sta raffreddando. Riaccendila qui sotto.
        </Hint>
      )}
    </section>
  );
}

/** How long a closed fridge has stayed off, against the hours it keeps the cold */
function FridgeBar({ since }: { since: string }) {
  const safe = HOME_FRIDGE_SAFE_HOURS * 60;
  const elapsed = minutesSince(since);
  const left = safe - elapsed;
  return (
    <div className="mt-4 rounded-xl bg-white/80 p-3">
      <div className="flex items-center gap-2 text-sm text-slate-700">
        <Refrigerator className="w-4 h-4 shrink-0 text-slate-500" />
        {left > 0 ? (
          <span>
            Il frigo, se resta chiuso, tiene il freddo ancora per circa <strong>{formatMinutes(left)}</strong>
          </span>
        ) : (
          <span>
            Il frigo è spento da più di {HOME_FRIDGE_SAFE_HOURS} ore: <strong>controlla gli alimenti</strong> prima di consumarli
          </span>
        )}
      </div>
      <div className="mt-2 h-2 rounded-full bg-slate-200 overflow-hidden" aria-hidden>
        <div className="h-full rounded-full bg-red-500" style={{ width: `${Math.min(100, (elapsed / safe) * 100)}%` }} />
      </div>
    </div>
  );
}

function StateTile({
  label,
  icon: Icon,
  value,
  tone,
  since,
}: {
  label: string;
  icon: typeof Zap;
  value: string;
  tone: Tone;
  since: string | null;
}) {
  const color = { ok: 'text-emerald-600', power: 'text-red-600', internet: 'text-amber-600', unknown: 'text-slate-400' }[tone];
  return (
    <div className="card">
      <div className="flex items-center gap-2 text-sm font-medium text-slate-500">
        <Icon className={cn('w-4 h-4', color)} /> {label}
      </div>
      <p className="mt-1 text-lg sm:text-xl font-bold text-slate-900">{value}</p>
      <p className="text-xs text-slate-500">{since ? `da ${formatMoment(since)}` : 'nessun segnale ancora'}</p>
    </div>
  );
}

function Hint({ icon: Icon = AlertTriangle, children }: { icon?: typeof Zap; children: React.ReactNode }) {
  return (
    <div className="flex items-start gap-2.5 rounded-xl border border-amber-200 bg-amber-50 px-3 py-2.5 text-sm text-amber-900">
      <Icon className="w-4 h-4 mt-0.5 shrink-0" />
      <p>{children}</p>
    </div>
  );
}
