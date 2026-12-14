import { useState } from 'react';
import { Link, useLocation, useNavigate, useParams } from 'react-router-dom';
import { format, parseISO } from 'date-fns';
import { it } from 'date-fns/locale';
import {
  ArrowLeft,
  ArrowRight,
  ArrowRightLeft,
  Check,
  Copy,
  Loader2,
  Mail,
  Paperclip,
  Pencil,
  Send,
  StickyNote,
  Plus,
  Trash2,
  UserPlus,
  Users,
  X,
} from 'lucide-react';
import { TRICOUNT_GROUP_NOTE_MAX_LENGTH } from '@budget/shared';
import type {
  TricountEntryDTO,
  TricountSplitMode,
  TricountGroupDTO,
  TricountInviteResultDTO,
  TricountMemberDTO,
} from '@budget/shared';
import { cn, formatCurrency } from '../lib/utils';
import { useAuthStore } from '../stores/authStore';
import {
  useAddTricountMember,
  useCreateTricountGroup,
  useDeleteTricountEntry,
  useDeleteTricountGroup,
  useInviteTricountMember,
  useRemoveTricountMember,
  useRenameTricountGroup,
  useSaveTricountEntry,
  useTricountGroup,
  useTricountGroups,
  useUpdateTricountGroupNote,
  useUpdateTricountMember,
} from '../hooks/useTricountQueries';
import { EntrySheet, type EntryDraft } from '../components/tricount/EntrySheet';

const errorMessage = (error: unknown) => (error instanceof Error ? error.message : null);

function balanceClass(value: number) {
  if (Math.round(value * 100) > 0) return 'text-emerald-600';
  if (Math.round(value * 100) < 0) return 'text-red-600';
  return 'text-slate-500';
}

/** What happened to an invitation email, with the link to share by hand if it didn't go out */
function InviteNotice({ invite, onClose }: { invite: TricountInviteResultDTO; onClose: () => void }) {
  const [copied, setCopied] = useState(false);
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(invite.link);
      setCopied(true);
    } catch {
      window.prompt('Copia il link', invite.link);
    }
  };
  const sent = invite.status === 'SENT';
  return (
    <div
      className={cn(
        'flex items-start gap-3 rounded-xl border px-4 py-3 text-sm',
        sent ? 'border-emerald-200 bg-emerald-50 text-emerald-800' : 'border-amber-200 bg-amber-50 text-amber-800'
      )}
    >
      {sent ? <Send className="mt-0.5 w-4 h-4 shrink-0" /> : <Mail className="mt-0.5 w-4 h-4 shrink-0" />}
      <div className="min-w-0 flex-1">
        <p>
          {sent
            ? `Invito inviato a ${invite.email}.`
            : invite.status === 'NOT_CONFIGURED'
              ? `L'invio email non è ancora configurato: manda tu il link a ${invite.email}.`
              : `Non sono riuscito a inviare l'email a ${invite.email}: manda tu il link.`}
        </p>
        {invite.error && <p className="mt-1 break-words text-xs opacity-80">Motivo: {invite.error}</p>}
        {!sent && (
          <button type="button" onClick={copy} className="mt-1.5 inline-flex items-center gap-1.5 font-medium underline">
            <Copy className="w-3.5 h-3.5" /> {copied ? 'Link copiato' : 'Copia link di invito'}
          </button>
        )}
      </div>
      <button type="button" onClick={onClose} className="p-0.5 opacity-60 hover:opacity-100" aria-label="Chiudi avviso">
        <X className="w-4 h-4" />
      </button>
    </div>
  );
}

function PageShell({ children }: { children: React.ReactNode }) {
  return (
    <div className="sm:ml-44 md:ml-48 lg:ml-52 2xl:ml-56 pb-28 sm:pb-12">
      <div className="mx-auto max-w-2xl">{children}</div>
    </div>
  );
}

export function Tricount() {
  const { groupId } = useParams<{ groupId: string }>();
  return <PageShell>{groupId ? <GroupView groupId={groupId} /> : <GroupList />}</PageShell>;
}

// ---------------------------------------------------------------------------
// Group list
// ---------------------------------------------------------------------------

function GroupList() {
  const { data: groups, isLoading } = useTricountGroups();
  const [isCreating, setIsCreating] = useState(false);

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between gap-3">
        <div>
          <h2 className="text-xl font-bold text-slate-900">Tricount</h2>
          <p className="text-sm text-slate-500">Spese condivise, divise come si deve.</p>
        </div>
        {!isCreating && (
          <button type="button" className="btn btn-primary" onClick={() => setIsCreating(true)}>
            <Plus className="w-4 h-4 mr-1.5" /> Nuovo gruppo
          </button>
        )}
      </div>

      {isCreating && <CreateGroupCard onDone={() => setIsCreating(false)} />}

      {isLoading ? (
        <div className="flex justify-center py-12"><Loader2 className="w-6 h-6 animate-spin text-slate-400" /></div>
      ) : groups && groups.length > 0 ? (
        <div className="space-y-2">
          {groups.map((group) => (
            <Link
              key={group.id}
              to={`/tricount/${group.id}`}
              className="card flex items-center gap-3 hover:border-slate-200 hover:shadow transition-all"
            >
              <div className="p-2.5 rounded-xl bg-sky-50 text-sky-600"><Users className="w-5 h-5" /></div>
              <div className="min-w-0 flex-1">
                <p className="font-semibold text-slate-900 truncate">{group.name}</p>
                <p className="text-xs text-slate-500">
                  {group.memberCount} persone · {formatCurrency(group.totalSpent)} spesi
                </p>
                {group.note && <p className="mt-0.5 truncate text-xs italic text-slate-400">{group.note}</p>}
              </div>
              <div className="text-right">
                <p className="text-[11px] text-slate-500">Il mio saldo</p>
                <p className={cn('font-semibold tabular-nums', balanceClass(group.myBalance))}>
                  {formatCurrency(group.myBalance)}
                </p>
              </div>
              <ArrowRight className="w-4 h-4 text-slate-300" />
            </Link>
          ))}
        </div>
      ) : (
        !isCreating && (
          <div className="card text-center py-10">
            <Users className="w-8 h-8 mx-auto text-slate-300" />
            <p className="mt-3 font-medium text-slate-700">Nessun gruppo ancora</p>
            <p className="mt-1 text-sm text-slate-500">
              Crea un gruppo e invita l'altra persona con la sua email Google: entrando nell'app lo vedrà subito.
            </p>
          </div>
        )
      )}
    </div>
  );
}

function CreateGroupCard({ onDone }: { onDone: () => void }) {
  const navigate = useNavigate();
  const user = useAuthStore((s) => s.user);
  const createGroup = useCreateTricountGroup();
  const [name, setName] = useState('');
  const [myName, setMyName] = useState(user?.name?.split(' ')[0] ?? '');
  const [otherName, setOtherName] = useState('');
  const [otherEmail, setOtherEmail] = useState('');

  const canSave = name.trim() && myName.trim() && (!otherEmail.trim() || otherName.trim());

  const submit = async () => {
    if (!canSave) return;
    const result = await createGroup.mutateAsync({
      name: name.trim(),
      myName: myName.trim(),
      members: otherName.trim() ? [{ displayName: otherName.trim(), email: otherEmail.trim() || null }] : [],
    });
    onDone();
    navigate(`/tricount/${result.id}`, { state: { invites: result.invites } });
  };

  return (
    <div className="card space-y-3">
      <div className="flex items-center justify-between">
        <h3 className="font-semibold text-slate-900">Nuovo gruppo</h3>
        <button type="button" onClick={onDone} className="p-1 text-slate-400 hover:text-slate-600" aria-label="Annulla">
          <X className="w-4 h-4" />
        </button>
      </div>
      <div>
        <label className="label" htmlFor="g-name">Nome del gruppo</label>
        <input id="g-name" className="input" value={name} onChange={(e) => setName(e.target.value)} placeholder="Es. Casa" autoFocus />
      </div>
      <div>
        <label className="label" htmlFor="g-me">Il tuo nome nel gruppo</label>
        <input id="g-me" className="input" value={myName} onChange={(e) => setMyName(e.target.value)} />
      </div>
      <div className="grid gap-3 sm:grid-cols-2">
        <div>
          <label className="label" htmlFor="g-other">Altra persona</label>
          <input id="g-other" className="input" value={otherName} onChange={(e) => setOtherName(e.target.value)} placeholder="Es. Fra" />
        </div>
        <div>
          <label className="label" htmlFor="g-email">La sua email Google</label>
          <input id="g-email" type="email" className="input" value={otherEmail} onChange={(e) => setOtherEmail(e.target.value)} placeholder="nome@gmail.com" />
        </div>
      </div>
      <p className="text-xs text-slate-500">
        Le mandiamo un'email di invito con il link: entrando con Google con quell'indirizzo potrà vedere il gruppo e aggiungere spese. Puoi aggiungere altre persone dopo.
      </p>
      {createGroup.error && <p className="text-sm text-red-600">{errorMessage(createGroup.error)}</p>}
      <button type="button" className="btn btn-primary w-full" disabled={!canSave || createGroup.isPending} onClick={submit}>
        {createGroup.isPending && <Loader2 className="w-4 h-4 mr-2 animate-spin" />}
        Crea gruppo
      </button>
    </div>
  );
}

// ---------------------------------------------------------------------------
// One group
// ---------------------------------------------------------------------------

type Tab = 'entries' | 'balances' | 'people';

function GroupView({ groupId }: { groupId: string }) {
  const { data: group, isLoading, error } = useTricountGroup(groupId);
  const location = useLocation();
  const [tab, setTab] = useState<Tab>('entries');
  const [createdInvites, setCreatedInvites] = useState<TricountInviteResultDTO[]>(
    () => (location.state as { invites?: TricountInviteResultDTO[] } | null)?.invites ?? []
  );
  const [sheet, setSheet] = useState<{ entry?: TricountEntryDTO; draft?: EntryDraft } | null>(null);
  const saveEntry = useSaveTricountEntry(groupId);
  const deleteEntry = useDeleteTricountEntry(groupId);

  if (isLoading) {
    return <div className="flex justify-center py-16"><Loader2 className="w-6 h-6 animate-spin text-slate-400" /></div>;
  }
  if (error || !group) {
    return (
      <div className="card text-center py-10">
        <p className="font-medium text-slate-700">Gruppo non disponibile</p>
        <p className="mt-1 text-sm text-slate-500">Non esiste o la tua email non è tra i partecipanti.</p>
        <Link to="/tricount" className="btn btn-secondary mt-4">Torna ai gruppi</Link>
      </div>
    );
  }

  const me = group.balances.find((b) => b.memberId === group.myMemberId);
  const closeSheet = () => {
    setSheet(null);
    saveEntry.reset();
    deleteEntry.reset();
  };

  return (
    <div className="space-y-4">
      <GroupHeader group={group} />
      <GroupNote group={group} />

      {createdInvites.map((invite) => (
        <InviteNotice
          key={invite.email}
          invite={invite}
          onClose={() => setCreatedInvites((list) => list.filter((i) => i.email !== invite.email))}
        />
      ))}

      <div className="grid grid-cols-2 gap-3">
        <div className="card py-3">
          <p className="text-xs text-slate-500">Totale spese</p>
          <p className="text-lg font-bold tabular-nums text-slate-900">{formatCurrency(group.totalSpent)}</p>
        </div>
        <div className="card py-3">
          <p className="text-xs text-slate-500">Il mio saldo</p>
          <p className={cn('text-lg font-bold tabular-nums', balanceClass(me?.balance ?? 0))}>
            {formatCurrency(me?.balance ?? 0)}
          </p>
        </div>
      </div>

      <div className="grid grid-cols-3 gap-1 rounded-xl bg-slate-100 p-1">
        {([
          ['entries', 'Spese'],
          ['balances', 'Saldi'],
          ['people', 'Persone'],
        ] as const).map(([value, label]) => (
          <button
            key={value}
            type="button"
            onClick={() => setTab(value)}
            className={cn(
              'rounded-lg py-1.5 text-sm font-medium transition-colors',
              tab === value ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-500'
            )}
          >
            {label}
          </button>
        ))}
      </div>

      {tab === 'entries' && <EntriesTab group={group} onOpen={(entry) => setSheet({ entry })} />}
      {tab === 'balances' && (
        <BalancesTab
          group={group}
          onSettle={(fromMemberId, toMemberId, amount) =>
            setSheet({ draft: { kind: 'TRANSFER', paidByMemberId: fromMemberId, toMemberId, amount, label: 'Rimborso' } })
          }
        />
      )}
      {tab === 'people' && <PeopleTab group={group} />}

      {tab === 'entries' && (
        <button
          type="button"
          onClick={() => setSheet({})}
          className="fixed bottom-20 right-4 sm:bottom-8 sm:right-8 z-30 flex items-center gap-2 rounded-full bg-slate-900 px-5 py-3.5 text-white shadow-lg hover:bg-slate-800"
        >
          <Plus className="w-5 h-5" /> <span className="font-medium">Aggiungi spesa</span>
        </button>
      )}

      <EntrySheet
        groupId={group.id}
        isOpen={sheet !== null}
        onClose={closeSheet}
        members={group.members}
        myMemberId={group.myMemberId}
        entry={sheet?.entry}
        draft={sheet?.draft}
        isSaving={saveEntry.isPending}
        isDeleting={deleteEntry.isPending}
        error={errorMessage(saveEntry.error) ?? errorMessage(deleteEntry.error)}
        onSave={(data, receipt) =>
          saveEntry.mutate(
            { entryId: sheet?.entry?.id, data, receipt },
            {
              onSuccess: ({ receiptError }) => {
                closeSheet();
                if (receiptError) window.alert(`Spesa salvata, ma la foto dello scontrino non è stata salvata: ${receiptError}`);
              },
            }
          )
        }
        onDelete={
          sheet?.entry
            ? () => {
                if (window.confirm('Eliminare questa voce? Sparirà anche dalle Dashboard collegate.')) {
                  deleteEntry.mutate(sheet.entry!.id, { onSuccess: closeSheet });
                }
              }
            : undefined
        }
      />
    </div>
  );
}

function GroupHeader({ group }: { group: TricountGroupDTO }) {
  const navigate = useNavigate();
  const rename = useRenameTricountGroup(group.id);
  const deleteGroup = useDeleteTricountGroup();
  const [isEditing, setIsEditing] = useState(false);
  const [name, setName] = useState(group.name);
  const isOwner = group.members.find((m) => m.isMe)?.isOwner ?? false;

  return (
    <div className="flex items-center gap-2">
      <Link to="/tricount" className="p-2 -ml-2 rounded-lg text-slate-500 hover:bg-slate-100" aria-label="Indietro">
        <ArrowLeft className="w-5 h-5" />
      </Link>
      {isEditing ? (
        <div className="flex flex-1 items-center gap-2">
          <input className="input" value={name} onChange={(e) => setName(e.target.value)} autoFocus />
          <button
            type="button"
            className="btn btn-primary"
            disabled={!name.trim() || rename.isPending}
            onClick={() => rename.mutate(name.trim(), { onSuccess: () => setIsEditing(false) })}
            aria-label="Salva nome"
          >
            <Check className="w-4 h-4" />
          </button>
        </div>
      ) : (
        <>
          <h2 className="flex-1 truncate text-xl font-bold text-slate-900">{group.name}</h2>
          <button type="button" onClick={() => { setName(group.name); setIsEditing(true); }} className="p-2 rounded-lg text-slate-400 hover:bg-slate-100 hover:text-slate-600" aria-label="Rinomina">
            <Pencil className="w-4 h-4" />
          </button>
          {isOwner && (
            <button
              type="button"
              onClick={() => {
                if (window.confirm(`Eliminare il gruppo "${group.name}" con tutte le spese? Le spese copiate nelle Dashboard verranno tolte.`)) {
                  deleteGroup.mutate(group.id, { onSuccess: () => navigate('/tricount') });
                }
              }}
              className="p-2 rounded-lg text-slate-400 hover:bg-red-50 hover:text-red-600"
              aria-label="Elimina gruppo"
            >
              <Trash2 className="w-4 h-4" />
            </button>
          )}
        </>
      )}
    </div>
  );
}

/** Free-text note about the whole group: every member sees it and can edit it */
function GroupNote({ group }: { group: TricountGroupDTO }) {
  const save = useUpdateTricountGroupNote(group.id);
  const [isEditing, setIsEditing] = useState(false);
  const [text, setText] = useState('');

  const startEditing = () => {
    setText(group.note ?? '');
    save.reset();
    setIsEditing(true);
  };
  const submit = (note: string | null) => save.mutate(note, { onSuccess: () => setIsEditing(false) });

  if (isEditing) {
    return (
      <div className="card space-y-2 border-amber-200 bg-amber-50/60">
        <label htmlFor="tricount-group-note" className="flex items-center gap-1.5 text-xs font-medium text-amber-800">
          <StickyNote className="w-3.5 h-3.5" /> Nota del gruppo
        </label>
        <textarea
          id="tricount-group-note"
          className="input min-h-[160px] resize-y bg-white"
          value={text}
          onChange={(e) => setText(e.target.value)}
          maxLength={TRICOUNT_GROUP_NOTE_MAX_LENGTH}
          placeholder="Es. viaggio in Sicilia 10-17 agosto, cassa comune per la spesa, IBAN per i rimborsi..."
          autoFocus
        />
        <p className="text-[11px] text-slate-400">
          Visibile e modificabile da tutti i partecipanti · {text.length}/{TRICOUNT_GROUP_NOTE_MAX_LENGTH}
        </p>
        <div className="flex items-center justify-end gap-2">
          {group.note && (
            <button
              type="button"
              className="btn btn-secondary mr-auto text-red-600"
              disabled={save.isPending}
              onClick={() => {
                if (window.confirm('Eliminare la nota del gruppo per tutti?')) submit(null);
              }}
            >
              Elimina
            </button>
          )}
          <button type="button" className="btn btn-secondary" disabled={save.isPending} onClick={() => setIsEditing(false)}>
            Annulla
          </button>
          <button
            type="button"
            className="btn btn-primary"
            disabled={save.isPending || text.trim() === (group.note ?? '')}
            onClick={() => submit(text)}
          >
            {save.isPending ? <Loader2 className="w-4 h-4 animate-spin" /> : 'Salva'}
          </button>
        </div>
        {save.error && <p className="text-xs text-red-600">{errorMessage(save.error)}</p>}
      </div>
    );
  }

  if (!group.note) {
    return (
      <button
        type="button"
        onClick={startEditing}
        className="flex w-full items-center gap-2 rounded-xl border border-dashed border-slate-200 px-4 py-2.5 text-sm text-slate-500 hover:border-slate-300 hover:bg-slate-50"
      >
        <StickyNote className="w-4 h-4" /> Aggiungi una nota al gruppo
      </button>
    );
  }

  return (
    <div className="card border-amber-200 bg-amber-50/60 py-3">
      <div className="flex items-start gap-2">
        <StickyNote className="mt-0.5 w-4 h-4 shrink-0 text-amber-600" />
        <p className="flex-1 whitespace-pre-wrap break-words text-sm text-slate-700">{group.note}</p>
        <button
          type="button"
          onClick={startEditing}
          className="-m-1 p-1 rounded-lg text-slate-400 hover:bg-amber-100 hover:text-slate-600"
          aria-label="Modifica nota"
        >
          <Pencil className="w-4 h-4" />
        </button>
      </div>
      {group.noteUpdatedAt && (
        <p className="mt-1.5 pl-6 text-[11px] text-slate-400">
          Modificata{group.noteUpdatedByName ? ` da ${group.noteUpdatedByName}` : ''} il{' '}
          {format(parseISO(group.noteUpdatedAt), "d MMM yyyy 'alle' HH:mm", { locale: it })}
        </p>
      )}
    </div>
  );
}

const SPLIT_LABELS: Record<TricountSplitMode, string> = {
  EQUAL: 'in parti uguali',
  SHARES: 'per quote',
  PERCENT: 'in percentuale',
  AMOUNTS: 'per importi',
};

function EntriesTab({ group, onOpen }: { group: TricountGroupDTO; onOpen: (entry: TricountEntryDTO) => void }) {
  const nameOf = (id: string) => group.members.find((m) => m.id === id)?.displayName ?? '?';

  if (group.entries.length === 0) {
    return (
      <div className="card text-center py-10">
        <p className="font-medium text-slate-700">Ancora nessuna spesa</p>
        <p className="mt-1 text-sm text-slate-500">Aggiungi la prima: la tua quota finirà anche nella Dashboard.</p>
      </div>
    );
  }

  const byDay = new Map<string, TricountEntryDTO[]>();
  for (const entry of group.entries) {
    byDay.set(entry.date, [...(byDay.get(entry.date) ?? []), entry]);
  }

  return (
    <div className="space-y-4">
      {[...byDay.entries()].map(([day, entries]) => (
        <div key={day}>
          <p className="mb-1.5 px-1 text-xs font-medium uppercase tracking-wide text-slate-400">
            {format(parseISO(day), 'EEEE d MMMM', { locale: it })}
          </p>
          <div className="card p-0 divide-y divide-slate-100">
            {entries.map((entry) => {
              const myShare = entry.shares.find((s) => s.memberId === group.myMemberId)?.amount ?? 0;
              const isTransfer = entry.kind === 'TRANSFER';
              return (
                <button
                  key={entry.id}
                  type="button"
                  onClick={() => onOpen(entry)}
                  className="flex w-full items-center gap-3 px-4 py-3 text-left hover:bg-slate-50"
                >
                  <div className={cn('p-2 rounded-xl', isTransfer ? 'bg-violet-50 text-violet-600' : 'bg-slate-100 text-slate-600')}>
                    {isTransfer ? <ArrowRightLeft className="w-4 h-4" /> : <Users className="w-4 h-4" />}
                  </div>
                  <div className="min-w-0 flex-1">
                    <p className="flex items-center gap-1.5 font-medium text-slate-900">
                      <span className="truncate">{entry.label}</span>
                      {entry.receipt && <Paperclip className="h-3.5 w-3.5 shrink-0 text-slate-400" aria-label="Scontrino allegato" />}
                    </p>
                    <p className="truncate text-xs text-slate-500">
                      {isTransfer
                        ? `${nameOf(entry.paidByMemberId)} → ${nameOf(entry.shares[0]?.memberId ?? '')}`
                        : `Pagato da ${entry.paidByMemberId === group.myMemberId ? 'me' : nameOf(entry.paidByMemberId)}`}
                      {!isTransfer && entry.splitMode !== 'EQUAL' && ` · ${SPLIT_LABELS[entry.splitMode]}`}
                      {entry.createdByName && ` · inserita da ${entry.createdByName}`}
                    </p>
                  </div>
                  <div className="text-right">
                    <p className="font-semibold tabular-nums text-slate-900">{formatCurrency(entry.amount)}</p>
                    {!isTransfer && (
                      <p className="text-[11px] tabular-nums text-slate-500">
                        {myShare > 0 ? `mia quota ${formatCurrency(myShare)}` : 'non partecipo'}
                      </p>
                    )}
                  </div>
                </button>
              );
            })}
          </div>
        </div>
      ))}
    </div>
  );
}

function BalancesTab({
  group,
  onSettle,
}: {
  group: TricountGroupDTO;
  onSettle: (fromMemberId: string, toMemberId: string, amount: number) => void;
}) {
  const nameOf = (id: string) => {
    const member = group.members.find((m) => m.id === id);
    return member ? (member.isMe ? `${member.displayName} (io)` : member.displayName) : '?';
  };
  const max = Math.max(1, ...group.balances.map((b) => Math.abs(b.balance)));

  return (
    <div className="space-y-4">
      <div className="card space-y-3">
        {group.balances.map((b) => (
          <div key={b.memberId}>
            <div className="flex items-center justify-between text-sm">
              <span className="font-medium text-slate-800">{nameOf(b.memberId)}</span>
              <span className={cn('font-semibold tabular-nums', balanceClass(b.balance))}>{formatCurrency(b.balance)}</span>
            </div>
            <div className="mt-1 flex h-2 rounded-full bg-slate-100">
              <div className="flex w-1/2 justify-end">
                {b.balance < 0 && <div className="h-2 rounded-l-full bg-red-400" style={{ width: `${(Math.abs(b.balance) / max) * 100}%` }} />}
              </div>
              <div className="flex w-1/2">
                {b.balance > 0 && <div className="h-2 rounded-r-full bg-emerald-400" style={{ width: `${(b.balance / max) * 100}%` }} />}
              </div>
            </div>
            <p className="mt-1 text-[11px] text-slate-500">
              Ha pagato {formatCurrency(b.paid)} · la sua parte {formatCurrency(b.owed)}
            </p>
          </div>
        ))}
      </div>

      <div>
        <p className="mb-1.5 px-1 text-xs font-medium uppercase tracking-wide text-slate-400">Come pareggiare</p>
        {group.settlements.length === 0 ? (
          <div className="card text-center text-sm text-slate-500">Siete in pari 🎉</div>
        ) : (
          <div className="card p-0 divide-y divide-slate-100">
            {group.settlements.map((s) => (
              <div key={`${s.fromMemberId}-${s.toMemberId}`} className="flex items-center gap-3 px-4 py-3">
                <p className="flex-1 text-sm text-slate-700">
                  <span className="font-medium">{nameOf(s.fromMemberId)}</span> deve{' '}
                  <span className="font-semibold tabular-nums">{formatCurrency(s.amount)}</span> a{' '}
                  <span className="font-medium">{nameOf(s.toMemberId)}</span>
                </p>
                <button type="button" className="btn btn-secondary text-xs" onClick={() => onSettle(s.fromMemberId, s.toMemberId, s.amount)}>
                  Rimborsato
                </button>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

function PeopleTab({ group }: { group: TricountGroupDTO }) {
  const addMember = useAddTricountMember(group.id);
  const updateMember = useUpdateTricountMember(group.id);
  const removeMember = useRemoveTricountMember(group.id);
  const inviteMember = useInviteTricountMember(group.id);
  const [invite, setInvite] = useState<TricountInviteResultDTO | null>(null);
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [editing, setEditing] = useState<string | null>(null);
  const me = group.members.find((m) => m.isMe);

  return (
    <div className="space-y-4">
      {me && (
        <label className="card flex items-start gap-3 cursor-pointer">
          <input
            type="checkbox"
            className="mt-1 h-4 w-4 rounded border-slate-300"
            checked={me.syncToDashboard}
            disabled={updateMember.isPending}
            onChange={(e) => updateMember.mutate({ memberId: me.id, data: { syncToDashboard: e.target.checked } })}
          />
          <span>
            <span className="block font-medium text-slate-900">Riporta la mia quota in Dashboard</span>
            <span className="block text-xs text-slate-500">
              Ogni spesa a cui partecipi diventa una spesa "Tricount" nella tua Dashboard, con solo la tua parte
              (come il flag Io/Fra). Si aggiorna o sparisce se la spesa cambia qui.
            </span>
          </span>
        </label>
      )}
      {me?.email && (
        <label className="card flex items-start gap-3 cursor-pointer">
          <input
            type="checkbox"
            className="mt-1 h-4 w-4 rounded border-slate-300"
            checked={me.emailNotifications}
            disabled={updateMember.isPending}
            onChange={(e) => updateMember.mutate({ memberId: me.id, data: { emailNotifications: e.target.checked } })}
          />
          <span>
            <span className="block font-medium text-slate-900">Avvisami via email</span>
            <span className="block text-xs text-slate-500">
              Ricevi una email a {me.email} quando qualcun altro aggiunge una spesa o un rimborso in questo gruppo.
            </span>
          </span>
        </label>
      )}

      {invite && <InviteNotice invite={invite} onClose={() => setInvite(null)} />}

      <div className="card p-0 divide-y divide-slate-100">
        {group.members.map((member) =>
          editing === member.id ? (
            <MemberEditor
              key={member.id}
              member={member}
              isSaving={updateMember.isPending}
              error={errorMessage(updateMember.error)}
              onCancel={() => { setEditing(null); updateMember.reset(); }}
              onSave={(data) =>
                updateMember.mutate(
                  { memberId: member.id, data },
                  {
                    onSuccess: (result) => {
                      setEditing(null);
                      if (result?.invite) setInvite(result.invite);
                    },
                  }
                )
              }
            />
          ) : (
            <div key={member.id} className="flex items-center gap-3 px-4 py-3">
              <div className="min-w-0 flex-1">
                <p className="font-medium text-slate-900">
                  {member.displayName}
                  {member.isMe && <span className="text-slate-400 font-normal"> (io)</span>}
                  {member.isOwner && <span className="ml-2 rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-medium text-slate-600">creatore</span>}
                </p>
                <p className="flex items-center gap-1 truncate text-xs text-slate-500">
                  {member.email ? (
                    <>
                      <Mail className="w-3 h-3" /> {member.email} ·{' '}
                      {member.hasJoined ? (
                        <span className="text-emerald-600">ha accesso</span>
                      ) : (
                        <span className="text-amber-600">invitato, non ancora entrato</span>
                      )}
                    </>
                  ) : (
                    'Senza account: solo nome'
                  )}
                </p>
              </div>
              {member.email && !member.hasJoined && (
                <button
                  type="button"
                  onClick={() => inviteMember.mutate(member.id, { onSuccess: setInvite })}
                  disabled={inviteMember.isPending}
                  className="p-2 rounded-lg text-slate-400 hover:bg-sky-50 hover:text-sky-600 disabled:opacity-50"
                  aria-label={`Reinvia invito a ${member.displayName}`}
                  title="Reinvia invito"
                >
                  {inviteMember.isPending && inviteMember.variables === member.id ? (
                    <Loader2 className="w-4 h-4 animate-spin" />
                  ) : (
                    <Send className="w-4 h-4" />
                  )}
                </button>
              )}
              <button type="button" onClick={() => setEditing(member.id)} className="p-2 rounded-lg text-slate-400 hover:bg-slate-100 hover:text-slate-600" aria-label={`Modifica ${member.displayName}`}>
                <Pencil className="w-4 h-4" />
              </button>
              {!member.isOwner && (
                <button
                  type="button"
                  onClick={() => {
                    if (window.confirm(`Rimuovere ${member.displayName} dal gruppo?`)) removeMember.mutate(member.id);
                  }}
                  className="p-2 rounded-lg text-slate-400 hover:bg-red-50 hover:text-red-600"
                  aria-label={`Rimuovi ${member.displayName}`}
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              )}
            </div>
          )
        )}
      </div>
      {removeMember.error && <p className="text-sm text-red-600">{errorMessage(removeMember.error)}</p>}
      {inviteMember.error && <p className="text-sm text-red-600">{errorMessage(inviteMember.error)}</p>}

      <div className="card space-y-3">
        <h3 className="flex items-center gap-2 font-semibold text-slate-900"><UserPlus className="w-4 h-4" /> Aggiungi persona</h3>
        <div className="grid gap-3 sm:grid-cols-2">
          <input className="input" value={name} onChange={(e) => setName(e.target.value)} placeholder="Nome" aria-label="Nome" />
          <input className="input" type="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="Email Google (facoltativa)" aria-label="Email Google" />
        </div>
        <p className="text-xs text-slate-500">
          Con l'email le arriva un invito con il link al gruppo: entra con Google e lo vede subito. Senza email resta solo un nome a cui assegnare spese.
        </p>
        {addMember.error && <p className="text-sm text-red-600">{errorMessage(addMember.error)}</p>}
        <button
          type="button"
          className="btn btn-primary w-full"
          disabled={!name.trim() || addMember.isPending}
          onClick={() =>
            addMember.mutate(
              { displayName: name.trim(), email: email.trim() || null },
              {
                onSuccess: (result) => {
                  setName('');
                  setEmail('');
                  if (result.invite) setInvite(result.invite);
                },
              }
            )
          }
        >
          Aggiungi
        </button>
      </div>
    </div>
  );
}

function MemberEditor({
  member,
  isSaving,
  error,
  onCancel,
  onSave,
}: {
  member: TricountMemberDTO;
  isSaving: boolean;
  error: string | null;
  onCancel: () => void;
  onSave: (data: { displayName: string; email?: string | null }) => void;
}) {
  const [name, setName] = useState(member.displayName);
  const [email, setEmail] = useState(member.email ?? '');
  return (
    <div className="space-y-2 px-4 py-3">
      <div className="grid gap-2 sm:grid-cols-2">
        <input className="input" value={name} onChange={(e) => setName(e.target.value)} aria-label="Nome" />
        <input
          className="input"
          type="email"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          placeholder="Email Google"
          aria-label="Email Google"
          disabled={member.isOwner}
        />
      </div>
      {error && <p className="text-sm text-red-600">{error}</p>}
      <div className="flex justify-end gap-2">
        <button type="button" className="btn btn-secondary" onClick={onCancel}>Annulla</button>
        <button
          type="button"
          className="btn btn-primary"
          disabled={!name.trim() || isSaving}
          onClick={() =>
            onSave(member.isOwner ? { displayName: name.trim() } : { displayName: name.trim(), email: email.trim() || null })
          }
        >
          Salva
        </button>
      </div>
    </div>
  );
}
