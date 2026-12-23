import { useEffect, useRef, useState } from 'react';
import { Camera, Loader2, ScanText, Trash2, X } from 'lucide-react';
import type { ReceiptTotalGuess, TricountEntryDTO, UploadTricountReceiptDTO } from '@budget/shared';
import { tricountApi } from '../../lib/tricountApi';
import { prepareReceiptPhoto } from '../../lib/receiptImage';
import { readReceiptTotal } from '../../lib/receiptOcr';
import { formatCurrency } from '../../lib/utils';

/** What saving the expense does to its receipt photo */
export type ReceiptChange =
  | { kind: 'keep' }
  | { kind: 'set'; blob: Blob; upload: UploadTricountReceiptDTO }
  | { kind: 'remove' };

type ReadState =
  | { status: 'idle' }
  | { status: 'reading' }
  | { status: 'done'; guess: ReceiptTotalGuess | null; applied: boolean }
  | { status: 'error' };

interface ReceiptFieldProps {
  groupId: string;
  entry?: TricountEntryDTO | null;
  change: ReceiptChange;
  onChange: (change: ReceiptChange) => void;
  /** Current amount typed in the form, to know whether a read total may fill it */
  amountIsEmpty: boolean;
  onUseAmount: (amount: number) => void;
}

/** Photo of the receipt: take or pick one, see it full screen, read its total */
export function ReceiptField({ groupId, entry, change, onChange, amountIsEmpty, onUseAmount }: ReceiptFieldProps) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [preparing, setPreparing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [read, setRead] = useState<ReadState>({ status: 'idle' });
  const [viewing, setViewing] = useState(false);
  const [savedBlob, setSavedBlob] = useState<Blob | null>(null);
  const [savedError, setSavedError] = useState(false);

  const hasSaved = Boolean(entry?.receipt) && change.kind === 'keep';
  const blob = change.kind === 'set' ? change.blob : hasSaved ? savedBlob : null;

  // The stored photo needs the auth header, so it is fetched rather than linked
  const entryId = entry?.id;
  const receiptStamp = entry?.receipt?.uploadedAt;
  useEffect(() => {
    setSavedBlob(null);
    setSavedError(false);
    if (!entryId || !receiptStamp) return;
    let cancelled = false;
    tricountApi
      .fetchReceipt(groupId, entryId)
      .then((result) => !cancelled && setSavedBlob(result))
      .catch(() => !cancelled && setSavedError(true));
    return () => {
      cancelled = true;
    };
  }, [groupId, entryId, receiptStamp]);

  const [url, setUrl] = useState<string | null>(null);
  useEffect(() => {
    if (!blob) {
      setUrl(null);
      return;
    }
    const objectUrl = URL.createObjectURL(blob);
    setUrl(objectUrl);
    return () => URL.revokeObjectURL(objectUrl);
  }, [blob]);

  const readTotal = async (image: Blob, fillIfEmpty: boolean) => {
    setRead({ status: 'reading' });
    try {
      const guess = await readReceiptTotal(image);
      const apply = Boolean(guess) && fillIfEmpty;
      if (guess && apply) onUseAmount(guess.amount);
      setRead({ status: 'done', guess, applied: apply });
    } catch {
      setRead({ status: 'error' });
    }
  };

  const handleFile = async (file: File | undefined) => {
    if (!file) return;
    setError(null);
    setRead({ status: 'idle' });
    setPreparing(true);
    try {
      const prepared = await prepareReceiptPhoto(file);
      onChange({ kind: 'set', ...prepared });
      setPreparing(false);
      // Read the total straight away: it is what the photo is mostly for
      await readTotal(prepared.blob, amountIsEmpty);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Impossibile usare questa foto');
    } finally {
      setPreparing(false);
    }
  };

  const removePhoto = () => {
    setRead({ status: 'idle' });
    onChange(entry?.receipt ? { kind: 'remove' } : { kind: 'keep' });
  };

  const showPhoto = change.kind === 'set' || hasSaved;

  return (
    <div>
      <span className="label">Scontrino</span>
      <input
        ref={inputRef}
        type="file"
        accept="image/*"
        className="hidden"
        aria-label="Foto dello scontrino"
        onChange={(e) => {
          void handleFile(e.target.files?.[0]);
          e.target.value = '';
        }}
      />

      {showPhoto ? (
        <div className="flex items-start gap-3 rounded-xl border border-slate-200 p-2">
          <button
            type="button"
            onClick={() => url && setViewing(true)}
            className="h-20 w-16 shrink-0 overflow-hidden rounded-lg bg-slate-100"
            aria-label="Apri lo scontrino"
          >
            {url ? (
              <img src={url} alt="Scontrino" className="h-full w-full object-cover" />
            ) : (
              <span className="flex h-full items-center justify-center text-slate-400">
                {savedError ? '!' : <Loader2 className="h-4 w-4 animate-spin" />}
              </span>
            )}
          </button>
          <div className="min-w-0 flex-1 space-y-1.5">
            {hasSaved && entry?.receipt?.uploadedByName && (
              <p className="text-xs text-slate-500">Allegato da {entry.receipt.uploadedByName}</p>
            )}
            {savedError && hasSaved && <p className="text-xs text-red-600">Impossibile caricare la foto</p>}
            <ReadResult read={read} amountIsEmpty={amountIsEmpty} onUseAmount={onUseAmount} onApplied={() =>
              setRead((current) => (current.status === 'done' ? { ...current, applied: true } : current))
            } />
            <div className="flex flex-wrap gap-x-3 gap-y-1">
              {blob && read.status !== 'reading' && (
                <button type="button" onClick={() => void readTotal(blob, amountIsEmpty)} className="inline-flex items-center gap-1 text-xs font-medium text-sky-600 hover:text-sky-700">
                  <ScanText className="h-3.5 w-3.5" /> Leggi importo
                </button>
              )}
              <button type="button" onClick={() => inputRef.current?.click()} className="inline-flex items-center gap-1 text-xs font-medium text-slate-600 hover:text-slate-800">
                <Camera className="h-3.5 w-3.5" /> Cambia
              </button>
              <button type="button" onClick={removePhoto} className="inline-flex items-center gap-1 text-xs font-medium text-red-600 hover:text-red-700">
                <Trash2 className="h-3.5 w-3.5" /> Rimuovi
              </button>
            </div>
          </div>
        </div>
      ) : (
        <button
          type="button"
          onClick={() => inputRef.current?.click()}
          disabled={preparing}
          className="flex w-full items-center justify-center gap-2 rounded-xl border border-dashed border-slate-300 px-3 py-3 text-sm font-medium text-slate-600 hover:border-slate-400 hover:bg-slate-50"
        >
          {preparing ? <Loader2 className="h-4 w-4 animate-spin" /> : <Camera className="h-4 w-4" />}
          {change.kind === 'remove' ? 'Allega un altro scontrino' : 'Fotografa o allega lo scontrino'}
        </button>
      )}
      {change.kind === 'remove' && (
        <p className="mt-1.5 text-xs text-slate-500">
          La foto verrà tolta quando salvi.{' '}
          <button type="button" onClick={() => onChange({ kind: 'keep' })} className="font-medium text-sky-600">Annulla</button>
        </p>
      )}
      {error && <p className="mt-1.5 text-xs text-red-600">{error}</p>}

      {viewing && url && (
        <div className="fixed inset-0 z-[60] flex items-center justify-center bg-black/90 p-4" onClick={() => setViewing(false)}>
          <button type="button" onClick={() => setViewing(false)} className="absolute right-4 top-4 rounded-full bg-white/10 p-2 text-white hover:bg-white/20" aria-label="Chiudi">
            <X className="h-5 w-5" />
          </button>
          <img src={url} alt="Scontrino" className="max-h-full max-w-full object-contain" />
        </div>
      )}
    </div>
  );
}

function ReadResult({
  read,
  amountIsEmpty,
  onUseAmount,
  onApplied,
}: {
  read: ReadState;
  amountIsEmpty: boolean;
  onUseAmount: (amount: number) => void;
  onApplied: () => void;
}) {
  if (read.status === 'reading') {
    return (
      <p className="inline-flex items-center gap-1.5 text-xs text-slate-500">
        <Loader2 className="h-3.5 w-3.5 animate-spin" /> Leggo l'importo dallo scontrino…
      </p>
    );
  }
  if (read.status === 'error') {
    return <p className="text-xs text-amber-600">Lettura non riuscita: inserisci l'importo a mano.</p>;
  }
  if (read.status !== 'done') return null;
  if (!read.guess) {
    return <p className="text-xs text-amber-600">Non ho trovato il totale: inserisci l'importo a mano.</p>;
  }
  const label = formatCurrency(read.guess.amount);
  const hint = read.guess.source === 'largest' ? ' (cifra più alta, controlla)' : '';
  if (read.applied) {
    return <p className="text-xs text-emerald-700">Importo letto: {label}{hint}. Controlla che sia giusto.</p>;
  }
  return (
    <p className="text-xs text-slate-600">
      Totale letto: {label}{hint}.{' '}
      <button
        type="button"
        onClick={() => {
          onUseAmount(read.guess!.amount);
          onApplied();
        }}
        className="font-medium text-sky-600 hover:text-sky-700"
      >
        {amountIsEmpty ? 'Usalo' : 'Usa questo importo'}
      </button>
    </p>
  );
}
