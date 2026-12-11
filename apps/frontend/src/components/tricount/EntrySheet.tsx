import { useEffect, useMemo, useState } from 'react';
import { ArrowRightLeft, Loader2, Minus, Plus, Receipt, Trash2 } from 'lucide-react';
import { format } from 'date-fns';
import type {
  Category,
  TricountEntryDTO,
  TricountEntryInputDTO,
  TricountEntryKind,
  TricountMemberDTO,
  TricountSplitMode,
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

/** Same rule as the server: floor of each exact share, leftover cents to the largest remainders */
function weightedShares(amount: number, weights: { id: string; weight: number }[]): Map<string, number> {
  const total = Math.round(amount * 100);
  const rows = weights.filter((w) => w.weight > 0);
  const totalWeight = rows.reduce((sum, r) => sum + r.weight, 0);
  const result = new Map<string, number>();
  if (!rows.length || !Number.isFinite(total) || total <= 0 || totalWeight <= 0) return result;
  const exact = rows.map((r) => (total * r.weight) / totalWeight);
  const cents = exact.map((x) => Math.floor(x + 1e-9));
  let leftover = total - cents.reduce((sum, c) => sum + c, 0);
  const order = exact
    .map((x, index) => ({ index, rest: x - Math.floor(x + 1e-9) }))
    .sort((a, b) => b.rest - a.rest || a.index - b.index);
  for (let i = 0; leftover > 0; i = (i + 1) % order.length, leftover--) cents[order[i].index] += 1;
  rows.forEach((r, index) => result.set(r.id, cents[index] / 100));
  return result;
}

/** 100% spread over the participants with two decimals, the rest on the first one */
function equalPercents(ids: string[]): Record<string, string> {
  if (!ids.length) return {};
  const base = Math.floor(10_000 / ids.length);
  const first = 10_000 - base * (ids.length - 1);
  return Object.fromEntries(ids.map((id, index) => [id, formatNumber((index === 0 ? first : base) / 100)]));
}

const parseAmount = (value: string) => parseFloat(value.replace(',', '.'));
const formatNumber = (value: number) => String(Math.round(value * 100) / 100).replace('.', ',');

const SPLIT_MODES: { value: TricountSplitMode; label: string }[] = [
  { value: 'EQUAL', label: 'Uguale' },
  { value: 'SHARES', label: 'Quote' },
  { value: 'PERCENT', label: '%' },
  { value: 'AMOUNTS', label: 'Importi' },
];

const SPLIT_HINTS: Record<TricountSplitMode, string> = {
  EQUAL: 'Diviso in parti uguali tra chi è spuntato.',
  SHARES: 'Es. 2 quote a me e 1 a Fra: io pago i due terzi.',
  PERCENT: 'Le percentuali devono fare 100%.',
  AMOUNTS: "Gli importi devono fare il totale della spesa.",
};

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
  const [mode, setMode] = useState<TricountSplitMode>('EQUAL');
  const [customAmounts, setCustomAmounts] = useState<Record<string, string>>({});
  const [shareCounts, setShareCounts] = useState<Record<string, string>>({});
  const [percents, setPercents] = useState<Record<string, string>>({});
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
      const savedMode: TricountSplitMode =
        entry.kind !== 'EXPENSE'
          ? 'EQUAL'
          : entry.splitMode === 'SHARES' || entry.splitMode === 'PERCENT'
            ? entry.splitMode
            : isEqual
              ? 'EQUAL'
              : 'AMOUNTS';
      setMode(savedMode);
      setCustomAmounts(Object.fromEntries(entry.shares.map((s) => [s.memberId, formatNumber(s.amount)])));
      const weightsOf = (fallback: string) =>
        Object.fromEntries(entry.shares.map((s) => [s.memberId, s.weight != null ? formatNumber(s.weight) : fallback]));
      setShareCounts(savedMode === 'SHARES' ? weightsOf('1') : Object.fromEntries(allIds.map((id) => [id, '1'])));
      setPercents(savedMode === 'PERCENT' ? weightsOf('0') : {});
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
      setMode('EQUAL');
      setCustomAmounts({});
      setShareCounts(Object.fromEntries(allIds.map((id) => [id, '1'])));
      setPercents({});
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
  const valueOf = (values: Record<string, string>, id: string) => Math.max(0, parseAmount(values[id] ?? '') || 0);
  const sumOf = (values: Record<string, string>) =>
    orderedParticipants.reduce((sum, id) => sum + valueOf(values, id), 0);
  const customTotal = sumOf(customAmounts);
  const percentTotal = sumOf(percents);
  const shareTotal = sumOf(shareCounts);
  const weightValues = mode === 'SHARES' ? shareCounts : percents;
  const weightedPreview = useMemo(
    () =>
      weightedShares(
        parsedAmount,
        orderedParticipants.map((id) => ({ id, weight: valueOf(weightValues, id) }))
      ),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [parsedAmount, orderedParticipants.join(','), weightValues]
  );
  const splitError: string | null = (() => {
    if (kind !== 'EXPENSE' || participants.length === 0) return null;
    if (mode === 'AMOUNTS' && Number.isFinite(parsedAmount) && Math.round(customTotal * 100) !== Math.round(parsedAmount * 100)) {
      return `Gli importi fanno ${formatCurrency(customTotal)}, la spesa è ${formatCurrency(parsedAmount)}.`;
    }
    if (mode === 'PERCENT' && Math.round(percentTotal * 100) !== 10_000) {
      return `Le percentuali fanno ${formatNumber(percentTotal)}%, devono fare 100%.`;
    }
    if (mode === 'SHARES' && shareTotal <= 0) return 'Assegna almeno una quota.';
    return null;
  })();

  const toggleParticipant = (id: string) =>
    setParticipants((current) => (current.includes(id) ? current.filter((p) => p !== id) : [...current, id]));

  const changeMode = (next: TricountSplitMode) => {
    setMode(next);
    if (next === 'PERCENT' && percentTotal === 0) setPercents(equalPercents(orderedParticipants));
    if (next === 'AMOUNTS' && customTotal === 0 && Number.isFinite(parsedAmount)) {
      setCustomAmounts(
        Object.fromEntries(
          [...(mode === 'EQUAL' ? preview : weightedPreview).entries()].map(([id, value]) => [id, formatNumber(value)])
        )
      );
    }
  };

  const stepShares = (id: string, delta: number) =>
    setShareCounts((cur) => ({ ...cur, [id]: formatNumber(Math.max(0, valueOf(cur, id) + delta)) }));

  /** Amount shown beside a participant when it is not typed in */
  const previewFor = (id: string): number | undefined =>
    mode === 'EQUAL' ? preview.get(id) : mode === 'AMOUNTS' ? undefined : weightedPreview.get(id);

  const canSave =
    label.trim().length > 0 &&
    Number.isFinite(parsedAmount) &&
    parsedAmount > 0 &&
    (kind === 'TRANSFER' ? Boolean(recipient) && recipient !== paidBy : participants.length > 0 && !splitError);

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
    } else if (mode === 'SHARES' || mode === 'PERCENT') {
      onSave({
        ...base,
        category,
        splitMode: mode,
        weights: orderedParticipants.map((memberId) => ({ memberId, weight: valueOf(weightValues, memberId) })),
      });
    } else if (mode === 'AMOUNTS') {
      onSave({
        ...base,
        category,
        customShares: orderedParticipants.map((memberId) => ({ memberId, amount: valueOf(customAmounts, memberId) })),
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
            <span className="label">Come dividere</span>
            <div className="mb-1.5 grid grid-cols-4 gap-1 rounded-xl bg-slate-100 p-1" role="radiogroup" aria-label="Come dividere">
              {SPLIT_MODES.map((option) => (
                <button
                  key={option.value}
                  type="button"
                  role="radio"
                  aria-checked={mode === option.value}
                  onClick={() => changeMode(option.value)}
                  className={cn(
                    'rounded-lg py-1.5 text-xs font-medium transition-colors',
                    mode === option.value ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-500'
                  )}
                >
                  {option.label}
                </button>
              ))}
            </div>
            <p className="mb-2 text-xs text-slate-500">{SPLIT_HINTS[mode]} Togli la spunta per escludere qualcuno.</p>
            <div className="divide-y divide-slate-100 rounded-xl border border-slate-200">
              {members.map((m) => {
                const checked = participants.includes(m.id);
                const shown = checked ? previewFor(m.id) : undefined;
                return (
                  <div key={m.id} className={cn('flex items-center gap-2 px-3 py-2', !checked && 'opacity-60')}>
                    <input
                      type="checkbox"
                      checked={checked}
                      onChange={() => toggleParticipant(m.id)}
                      className="h-4 w-4 rounded border-slate-300"
                      aria-label={m.displayName}
                    />
                    <span className="min-w-0 flex-1 truncate text-sm text-slate-800">
                      {m.displayName}{m.id === myMemberId ? ' (io)' : ''}
                    </span>
                    {mode === 'SHARES' && checked && (
                      <div className="flex items-center gap-1">
                        <button type="button" onClick={() => stepShares(m.id, -1)} className="rounded-md p-1 text-slate-500 hover:bg-slate-100" aria-label={`Una quota in meno a ${m.displayName}`}>
                          <Minus className="h-3.5 w-3.5" />
                        </button>
                        <input
                          className="input w-12 px-1 py-1 text-center"
                          inputMode="decimal"
                          value={shareCounts[m.id] ?? ''}
                          onChange={(e) => setShareCounts((cur) => ({ ...cur, [m.id]: e.target.value }))}
                          aria-label={`Quote di ${m.displayName}`}
                        />
                        <button type="button" onClick={() => stepShares(m.id, 1)} className="rounded-md p-1 text-slate-500 hover:bg-slate-100" aria-label={`Una quota in più a ${m.displayName}`}>
                          <Plus className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    )}
                    {mode === 'PERCENT' && checked && (
                      <div className="flex items-center gap-1">
                        <input
                          className="input w-16 py-1 text-right"
                          inputMode="decimal"
                          value={percents[m.id] ?? ''}
                          onChange={(e) => setPercents((cur) => ({ ...cur, [m.id]: e.target.value }))}
                          placeholder="0"
                          aria-label={`Percentuale di ${m.displayName}`}
                        />
                        <span className="text-xs text-slate-500">%</span>
                      </div>
                    )}
                    {mode === 'AMOUNTS' ? (
                      <input
                        className="input w-24 py-1 text-right"
                        inputMode="decimal"
                        disabled={!checked}
                        value={checked ? customAmounts[m.id] ?? '' : ''}
                        onChange={(e) => setCustomAmounts((cur) => ({ ...cur, [m.id]: e.target.value }))}
                        placeholder="0,00"
                        aria-label={`Quota di ${m.displayName}`}
                      />
                    ) : (
                      <span className="w-16 text-right text-sm tabular-nums text-slate-500">
                        {shown !== undefined ? formatCurrency(shown) : '—'}
                      </span>
                    )}
                  </div>
                );
              })}
            </div>
            {splitError && <p className="mt-1.5 text-xs text-amber-600">{splitError}</p>}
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
