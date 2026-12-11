import { useEffect, useMemo, useState } from 'react';
import { ArrowRightLeft, Loader2, Receipt, Trash2 } from 'lucide-react';
import { format } from 'date-fns';
import type {
  Category,
  TricountEntryDTO,
  TricountEntryInputDTO,
  TricountEntryKind,
  TricountMemberDTO,
} from '@budget/shared';
import { Sheet } from '../kitchen/Sheet';
import { ReceiptField, type ReceiptChange } from './ReceiptField';
import { cn, formatCurrency, getCategoryLabel } from '../../lib/utils';

const DASHBOARD_CATEGORIES: Category[] = ['NEEDS', 'WANTS', 'EXTRA'];

/** Same rule as the server: leftover cents go to the first participants */
function equalShares(amount: number, ids: string[]): Map<string, number> {
  const total = Math.round(amount * 100);
  const result = new Map<string, number>();
  if (!ids.length || !Number.isFinite(total) || total <= 0) return result;
  const base = Math.floor(total / ids.length);
  const remainder = total - base * ids.length;
  ids.forEach((id, index) => result.set(id, (base + (index < remainder ? 1 : 0)) / 100));
  return result;
}

const parseAmount = (value: string) => parseFloat(value.replace(',', '.'));

export interface EntryDraft {
  kind: TricountEntryKind;
  paidByMemberId?: string;
  toMemberId?: string;
  amount?: number;
  label?: string;
}

interface EntrySheetProps {
  groupId: string;
  isOpen: boolean;
  onClose: () => void;
  members: TricountMemberDTO[];
  myMemberId: string;
  entry?: TricountEntryDTO | null;
  draft?: EntryDraft | null;
  isSaving: boolean;
  isDeleting: boolean;
  error?: string | null;
  onSave: (data: TricountEntryInputDTO, receipt: ReceiptChange) => void;
  onDelete?: () => void;
}

export function EntrySheet({
  groupId,
  isOpen,
  onClose,
  members,
  myMemberId,
  entry,
  draft,
  isSaving,
  isDeleting,
  error,
  onSave: saveWithReceipt,
  onDelete,
}: EntrySheetProps) {
  const [kind, setKind] = useState<TricountEntryKind>('EXPENSE');
  const [label, setLabel] = useState('');
  const [amount, setAmount] = useState('');
  const [date, setDate] = useState(format(new Date(), 'yyyy-MM-dd'));
  const [paidBy, setPaidBy] = useState(myMemberId);
  const [category, setCategory] = useState<Category>('NEEDS');
  const [notes, setNotes] = useState('');
  const [participants, setParticipants] = useState<string[]>([]);
  const [custom, setCustom] = useState(false);
  const [customAmounts, setCustomAmounts] = useState<Record<string, string>>({});
  const [recipient, setRecipient] = useState('');
  const [receipt, setReceipt] = useState<ReceiptChange>({ kind: 'keep' });

  // Reset the form each time the sheet opens
  useEffect(() => {
    if (!isOpen) return;
    setReceipt({ kind: 'keep' });
    const allIds = members.map((m) => m.id);
    if (entry) {
      setKind(entry.kind);
      setLabel(entry.label);
      setAmount(String(entry.amount).replace('.', ','));
      setDate(entry.date);
      setPaidBy(entry.paidByMemberId);
      setCategory(entry.category);
      setNotes(entry.notes ?? '');
      const shareIds = entry.shares.map((s) => s.memberId);
      setParticipants(shareIds);
      const equal = equalShares(entry.amount, shareIds);
      const isEqual = entry.shares.every((s) => equal.get(s.memberId) === s.amount);
      setCustom(entry.kind === 'EXPENSE' && !isEqual);
      setCustomAmounts(
        Object.fromEntries(entry.shares.map((s) => [s.memberId, String(s.amount).replace('.', ',')]))
      );
      setRecipient(entry.kind === 'TRANSFER' ? shareIds[0] ?? '' : '');
    } else {
      const payer = draft?.paidByMemberId ?? myMemberId;
      setKind(draft?.kind ?? 'EXPENSE');
      setLabel(draft?.label ?? '');
      setAmount(draft?.amount ? String(draft.amount).replace('.', ',') : '');
      setDate(format(new Date(), 'yyyy-MM-dd'));
      setPaidBy(payer);
      setCategory('NEEDS');
      setNotes('');
      setParticipants(allIds);
      setCustom(false);
      setCustomAmounts({});
      setRecipient(draft?.toMemberId ?? allIds.find((id) => id !== payer) ?? '');
    }
  }, [isOpen, entry, draft, members, myMemberId]);

  const parsedAmount = parseAmount(amount);
  const orderedParticipants = members.map((m) => m.id).filter((id) => participants.includes(id));
  const preview = useMemo(
    () => equalShares(parsedAmount, orderedParticipants),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [parsedAmount, orderedParticipants.join(',')]
  );
  const customTotal = Object.entries(customAmounts)
    .filter(([id]) => participants.includes(id))
    .reduce((sum, [, value]) => sum + (parseAmount(value) || 0), 0);
  const customMismatch =
    custom && Number.isFinite(parsedAmount) && Math.round(customTotal * 100) !== Math.round(parsedAmount * 100);

  const toggleParticipant = (id: string) =>
    setParticipants((current) => (current.includes(id) ? current.filter((p) => p !== id) : [...current, id]));

  const canSave =
    label.trim().length > 0 &&
    Number.isFinite(parsedAmount) &&
    parsedAmount > 0 &&
    (kind === 'TRANSFER' ? Boolean(recipient) && recipient !== paidBy : participants.length > 0 && !customMismatch);

  // A reimbursement has no receipt: one attached before switching is dropped
  const onSave = (data: TricountEntryInputDTO) =>
    saveWithReceipt(
      data,
      data.kind === 'TRANSFER' ? (entry?.receipt ? { kind: 'remove' } : { kind: 'keep' }) : receipt
    );

  const handleSave = () => {
    if (!canSave) return;
    const base = {
      kind,
      label: label.trim(),
      amount: Math.round(parsedAmount * 100) / 100,
      date,
      paidByMemberId: paidBy,
      notes: notes.trim() || null,
    };
    if (kind === 'TRANSFER') {
      onSave({ ...base, participantIds: [recipient] });
    } else if (custom) {
      onSave({
        ...base,
        category,
        customShares: orderedParticipants.map((memberId) => ({
          memberId,
          amount: parseAmount(customAmounts[memberId] ?? '0') || 0,
        })),
      });
    } else {
      onSave({ ...base, category, participantIds: orderedParticipants });
    }
  };

  const nameOf = (id: string) => members.find((m) => m.id === id)?.displayName ?? '?';

  return (
    <Sheet
      isOpen={isOpen}
      onClose={onClose}
      title={entry ? (kind === 'TRANSFER' ? 'Modifica rimborso' : 'Modifica spesa') : kind === 'TRANSFER' ? 'Nuovo rimborso' : 'Nuova spesa'}
      icon={kind === 'TRANSFER' ? <ArrowRightLeft className="w-5 h-5" /> : <Receipt className="w-5 h-5" />}
      footer={
        <div className="flex items-center gap-2">
          {entry && onDelete && (
            <button type="button" onClick={onDelete} disabled={isDeleting} className="btn btn-secondary text-red-600" aria-label="Elimina">
              {isDeleting ? <Loader2 className="w-4 h-4 animate-spin" /> : <Trash2 className="w-4 h-4" />}
            </button>
          )}
          <button type="button" onClick={handleSave} disabled={!canSave || isSaving} className="btn btn-primary flex-1">
            {isSaving && <Loader2 className="w-4 h-4 mr-2 animate-spin" />}
            Salva
          </button>
        </div>
      }
    >
      <div className="space-y-4">
        {!entry && (
          <div className="grid grid-cols-2 gap-1 rounded-xl bg-slate-100 p-1">
            {(['EXPENSE', 'TRANSFER'] as const).map((value) => (
              <button
                key={value}
                type="button"
                onClick={() => {
                  setKind(value);
                  if (value === 'TRANSFER' && !label) setLabel('Rimborso');
                  if (value === 'EXPENSE' && label === 'Rimborso') setLabel('');
                }}
                className={cn(
                  'rounded-lg py-1.5 text-sm font-medium transition-colors',
                  kind === value ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-500'
                )}
              >
                {value === 'EXPENSE' ? 'Spesa' : 'Rimborso'}
              </button>
            ))}
          </div>
        )}

        <div>
          <label className="label" htmlFor="tc-label">Descrizione</label>
          <input id="tc-label" className="input" value={label} onChange={(e) => setLabel(e.target.value)} placeholder="Es. Spesa Esselunga" autoFocus={!entry} />
        </div>

        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className="label" htmlFor="tc-amount">Importo (€)</label>
            <input id="tc-amount" className="input" inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value)} placeholder="0,00" />
          </div>
          <div>
            <label className="label" htmlFor="tc-date">Data</label>
            <input id="tc-date" type="date" className="input" value={date} onChange={(e) => setDate(e.target.value)} />
          </div>
        </div>

        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className="label" htmlFor="tc-paid">{kind === 'TRANSFER' ? 'Da' : 'Pagato da'}</label>
            <select id="tc-paid" className="input" value={paidBy} onChange={(e) => setPaidBy(e.target.value)}>
              {members.map((m) => (
                <option key={m.id} value={m.id}>{m.displayName}{m.id === myMemberId ? ' (io)' : ''}</option>
              ))}
            </select>
          </div>
          {kind === 'TRANSFER' ? (
            <div>
              <label className="label" htmlFor="tc-to">A</label>
              <select id="tc-to" className="input" value={recipient} onChange={(e) => setRecipient(e.target.value)}>
                <option value="" disabled>Scegli…</option>
                {members.filter((m) => m.id !== paidBy).map((m) => (
                  <option key={m.id} value={m.id}>{m.displayName}{m.id === myMemberId ? ' (io)' : ''}</option>
                ))}
              </select>
            </div>
          ) : (
            <div>
              <label className="label" htmlFor="tc-cat">Categoria Dashboard</label>
              <select id="tc-cat" className="input" value={category} onChange={(e) => setCategory(e.target.value as Category)}>
                {DASHBOARD_CATEGORIES.map((c) => (
                  <option key={c} value={c}>{getCategoryLabel(c)}</option>
                ))}
              </select>
            </div>
          )}
        </div>

        {kind === 'EXPENSE' && (
          <div>
            <div className="flex items-center justify-between mb-1.5">
              <span className="label mb-0">Per chi</span>
              <button type="button" onClick={() => setCustom((v) => !v)} className="text-xs font-medium text-sky-600 hover:text-sky-700">
                {custom ? 'Dividi in parti uguali' : 'Quote personalizzate'}
              </button>
            </div>
            <div className="divide-y divide-slate-100 rounded-xl border border-slate-200">
              {members.map((m) => {
                const checked = participants.includes(m.id);
                return (
                  <div key={m.id} className="flex items-center gap-3 px-3 py-2">
                    <input
                      type="checkbox"
                      checked={checked}
                      onChange={() => toggleParticipant(m.id)}
                      className="h-4 w-4 rounded border-slate-300"
                      aria-label={m.displayName}
                    />
                    <span className="flex-1 text-sm text-slate-800">{m.displayName}{m.id === myMemberId ? ' (io)' : ''}</span>
                    {custom ? (
                      <input
                        className="input w-24 py-1 text-right"
                        inputMode="decimal"
                        disabled={!checked}
                        value={customAmounts[m.id] ?? ''}
                        onChange={(e) => setCustomAmounts((cur) => ({ ...cur, [m.id]: e.target.value }))}
                        placeholder="0,00"
                        aria-label={`Quota di ${m.displayName}`}
                      />
                    ) : (
                      <span className="text-sm tabular-nums text-slate-500">
                        {checked && preview.has(m.id) ? formatCurrency(preview.get(m.id)!) : '—'}
                      </span>
                    )}
                  </div>
                );
              })}
            </div>
            {customMismatch && (
              <p className="mt-1.5 text-xs text-amber-600">
                Le quote fanno {formatCurrency(customTotal)}, l'importo è {formatCurrency(parsedAmount)}.
              </p>
            )}
            {participants.length > 0 && !participants.includes(myMemberId) && (
              <p className="mt-1.5 text-xs text-slate-500">Non partecipi a questa spesa: non finirà nella tua Dashboard.</p>
            )}
          </div>
        )}

        {kind === 'TRANSFER' && recipient && paidBy !== recipient && (
          <p className="text-sm text-slate-600">
            {nameOf(paidBy)} restituisce {Number.isFinite(parsedAmount) ? formatCurrency(parsedAmount) : '…'} a {nameOf(recipient)}. I rimborsi non vanno in Dashboard.
          </p>
        )}

        {kind === 'EXPENSE' && (
          <ReceiptField
            groupId={groupId}
            entry={entry}
            change={receipt}
            onChange={setReceipt}
            amountIsEmpty={!amount.trim()}
            onUseAmount={(value) => setAmount(value.toFixed(2).replace('.', ','))}
          />
        )}

        <div>
          <label className="label" htmlFor="tc-notes">Note</label>
          <input id="tc-notes" className="input" value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="Facoltative" />
        </div>

        {error && <p className="text-sm text-red-600">{error}</p>}
      </div>
    </Sheet>
  );
}
