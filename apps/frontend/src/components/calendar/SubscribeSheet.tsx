import { useState } from 'react';
import { CalendarPlus, Check, Copy, Loader2, RefreshCw, Smartphone } from 'lucide-react';
import { Sheet } from '../kitchen/Sheet';
import { useResetSharedCalendarFeed, useSharedCalendarFeed } from '../../hooks/useSharedCalendarQueries';

interface SubscribeSheetProps {
  calendarId: string;
  calendarName: string;
  isOpen: boolean;
  onClose: () => void;
}

const isApple = () => typeof navigator !== 'undefined' && /iPhone|iPad|iPod|Macintosh/.test(navigator.userAgent);

/**
 * "Add to my calendar": a personal iCal link that the phone calendar subscribes to,
 * so the shared events show up there and stay in sync.
 */
export function SubscribeSheet({ calendarId, calendarName, isOpen, onClose }: SubscribeSheetProps) {
  const { data: feed, isLoading, error } = useSharedCalendarFeed(calendarId, isOpen);
  const resetFeed = useResetSharedCalendarFeed(calendarId);
  const [copied, setCopied] = useState(false);
  const apple = isApple();

  const copy = async () => {
    if (!feed) return;
    try {
      await navigator.clipboard.writeText(feed.url);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      window.prompt('Copia il link', feed.url);
    }
  };

  const iphone = feed && (
    <section className="space-y-2">
      <a href={feed.webcalUrl} className="btn btn-primary w-full flex items-center justify-center gap-2">
        <CalendarPlus className="w-4 h-4" /> Aggiungi al calendario dell'iPhone
      </a>
      <p className="text-xs text-slate-500 leading-relaxed">
        Conferma con <strong>Iscriviti</strong>. Nella schermata che segue, alla voce <em>Rimuovi</em> lascia spento{' '}
        <strong>Avvisi</strong>: così l'iPhone ti avvisa 30 minuti prima di ogni evento con orario. Gli eventi si aggiornano
        da soli (in Impostazioni &gt; Calendario &gt; Account puoi scegliere ogni quanto).
      </p>
    </section>
  );

  const google = feed && (
    <section className="space-y-2">
      <a
        href={feed.googleUrl}
        target="_blank"
        rel="noreferrer"
        className="btn btn-secondary w-full flex items-center justify-center gap-2"
      >
        <Smartphone className="w-4 h-4" /> Aggiungi a Google Calendar
      </a>
      <p className="text-xs text-slate-500 leading-relaxed">
        Si apre Google Calendar sul web: conferma con <strong>Aggiungi</strong> e il calendario compare anche nell'app sul
        telefono Android. Google però lo aggiorna solo ogni qualche ora e di solito non manda promemoria per i calendari
        aggiunti da link: per gli avvisi sul telefono resta l'email con l'invito, che arriva quando qualcun altro aggiunge un
        evento.
      </p>
    </section>
  );

  return (
    <Sheet
      isOpen={isOpen}
      onClose={onClose}
      title="Aggiungi al mio calendario"
      subtitle={`Gli eventi di "${calendarName}" nel calendario del telefono`}
      icon={<Smartphone className="w-5 h-5" />}
    >
      {isLoading && (
        <div className="flex justify-center py-8">
          <Loader2 className="w-5 h-5 animate-spin text-slate-400" />
        </div>
      )}
      {error && <p className="text-sm text-red-600">Non riesco a creare il link. Riprova tra poco.</p>}
      {feed && (
        <div className="space-y-5">
          {apple ? (
            <>
              {iphone}
              {google}
            </>
          ) : (
            <>
              {google}
              {iphone}
            </>
          )}

          <section className="space-y-2">
            <p className="label">Oppure copia il link</p>
            <div className="flex gap-2">
              <input className="input flex-1 min-w-0 text-xs text-slate-500" value={feed.url} readOnly onFocus={(e) => e.target.select()} />
              <button type="button" onClick={copy} className="btn btn-secondary shrink-0" aria-label="Copia il link">
                {copied ? <Check className="w-4 h-4 text-emerald-600" /> : <Copy className="w-4 h-4" />}
              </button>
            </div>
            <p className="text-xs text-slate-500 leading-relaxed">
              Il link è personale: chi lo ha vede gli eventi di questo calendario. Se l'hai condiviso per sbaglio, creane uno
              nuovo e quello vecchio smette di funzionare.
            </p>
            <button
              type="button"
              disabled={resetFeed.isPending}
              onClick={() => {
                if (window.confirm('Creare un nuovo link? I calendari iscritti con quello vecchio smettono di aggiornarsi.')) {
                  resetFeed.mutate();
                }
              }}
              className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-600 hover:text-slate-900"
            >
              {resetFeed.isPending ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <RefreshCw className="w-3.5 h-3.5" />}
              Crea un nuovo link
            </button>
          </section>
        </div>
      )}
    </Sheet>
  );
}
