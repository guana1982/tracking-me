import { useEffect, useMemo, useState } from 'react';
import { Navigate, useLocation, useNavigate, useParams } from 'react-router-dom';
import { endOfMonth, format, parseISO, startOfMonth } from 'date-fns';
import { it } from 'date-fns/locale';
import {
  CalendarDays,
  ChevronDown,
  Clock,
  Loader2,
  LogOut,
  Mail,
  Pencil,
  Plus,
  Send,
  Smartphone,
  Trash2,
  UserPlus,
  Users,
  X,
} from 'lucide-react';
import type {
  SharedCalendarDTO,
  SharedCalendarEventDTO,
  SharedCalendarInviteResultDTO,
} from '@budget/shared';
import { cn } from '../lib/utils';
import { useAuthStore } from '../stores/authStore';
import {
  useAddSharedCalendarMember,
  useCreateSharedCalendar,
  useDeleteSharedCalendar,
  useDeleteSharedCalendarEvent,
  useInviteSharedCalendarMember,
  useRemoveSharedCalendarMember,
  useRenameSharedCalendar,
  useSaveSharedCalendarEvent,
  useSharedCalendar,
  useSharedCalendarEvents,
  useSharedCalendars,
  useUpdateSharedCalendarMember,
} from '../hooks/useSharedCalendarQueries';
import { italianHoliday } from '../lib/italianHolidays';
import { EVENT_COLORS, eventOnDay, monthGridDays, SharedMonthCalendar } from '../components/calendar/SharedMonthCalendar';
import { EventSheet } from '../components/calendar/EventSheet';
import { SubscribeSheet } from '../components/calendar/SubscribeSheet';
import { InviteNotice } from '../components/InviteNotice';
import { Sheet } from '../components/kitchen/Sheet';

const LAST_CALENDAR_KEY = 'shared-calendar:last';
const errorMessage = (error: unknown) => (error instanceof Error ? error.message : null);
const todayKey = () => format(new Date(), 'yyyy-MM-dd');

function rememberCalendar(calendarId: string | null) {
  try {
    if (calendarId) localStorage.setItem(LAST_CALENDAR_KEY, calendarId);
    else localStorage.removeItem(LAST_CALENDAR_KEY);
  } catch {
    // Storage unavailable: the first calendar opens instead
  }
}

function PageShell({ children }: { children: React.ReactNode }) {
  return (
    <div className="sm:ml-44 md:ml-48 lg:ml-52 2xl:ml-56 pb-28 sm:pb-12">
      <div className="mx-auto max-w-5xl">{children}</div>
    </div>
  );
}

export function SharedCalendar() {
  const { calendarId } = useParams<{ calendarId: string }>();
  return <PageShell>{calendarId ? <CalendarView calendarId={calendarId} /> : <CalendarIndex />}</PageShell>;
}

// ---------------------------------------------------------------------------
// /calendario: open the last calendar, or offer to create the first one
// ---------------------------------------------------------------------------

function CalendarIndex() {
  const { data: calendars, isLoading } = useSharedCalendars();
  if (isLoading) {
    return <div className="flex justify-center py-16"><Loader2 className="w-6 h-6 animate-spin text-slate-400" /></div>;
  }
  if (calendars && calendars.length > 0) {
    let last: string | null = null;
    try {
      last = localStorage.getItem(LAST_CALENDAR_KEY);
    } catch {
      // ignore
    }
    const target = calendars.find((c) => c.id === last) ?? calendars[0];
    return <Navigate to={`/calendario/${target.id}`} replace />;
  }
  return (
    <div className="mx-auto max-w-xl space-y-4">
      <div>
        <h2 className="text-xl font-bold text-slate-900">Calendario condiviso</h2>
        <p className="text-sm text-slate-500">Un calendario in comune: chi inviti vede gli eventi di tutti e può aggiungerne.</p>
      </div>
      <CreateCalendarCard />
    </div>
  );
}

function CreateCalendarCard({ onCancel }: { onCancel?: () => void }) {
  const navigate = useNavigate();
  const user = useAuthStore((s) => s.user);
  const create = useCreateSharedCalendar();
  const [name, setName] = useState('');
  const [myName, setMyName] = useState(user?.name?.split(' ')[0] ?? '');
  const [people, setPeople] = useState([{ name: '', email: '' }]);

  const filled = people.filter((p) => p.name.trim() || p.email.trim());
  const canSave = name.trim() && myName.trim() && filled.every((p) => p.name.trim() && p.email.trim());

  const submit = async () => {
    if (!canSave) return;
    const result = await create.mutateAsync({
      name: name.trim(),
      myName: myName.trim(),
      members: filled.map((p) => ({ displayName: p.name.trim(), email: p.email.trim() })),
    });
    onCancel?.();
    navigate(`/calendario/${result.id}`, { state: { invites: result.invites } });
  };

  return (
    <div className="card space-y-3">
      <div className="flex items-center justify-between">
        <h3 className="font-semibold text-slate-900">Nuovo calendario</h3>
        {onCancel && (
          <button type="button" onClick={onCancel} className="p-1 text-slate-400 hover:text-slate-600" aria-label="Annulla">
            <X className="w-4 h-4" />
          </button>
        )}
      </div>
      <div>
        <label className="label" htmlFor="c-name">Nome del calendario</label>
        <input id="c-name" className="input" value={name} onChange={(e) => setName(e.target.value)} placeholder="Es. Famiglia" autoFocus />
      </div>
      <div>
        <label className="label" htmlFor="c-me">Il tuo nome nel calendario</label>
        <input id="c-me" className="input" value={myName} onChange={(e) => setMyName(e.target.value)} />
      </div>
      <div className="space-y-2">
        <p className="label mb-0">Persone da invitare</p>
        {people.map((person, index) => (
          <div key={index} className="grid gap-2 sm:grid-cols-[1fr_1.4fr_auto]">
            <input
              className="input"
              value={person.name}
              onChange={(e) => setPeople(people.map((p, i) => (i === index ? { ...p, name: e.target.value } : p)))}
              placeholder="Nome"
              aria-label={`Nome persona ${index + 1}`}
            />
            <input
              className="input"
              type="email"
              value={person.email}
              onChange={(e) => setPeople(people.map((p, i) => (i === index ? { ...p, email: e.target.value } : p)))}
              placeholder="nome@gmail.com"
              aria-label={`Email Google persona ${index + 1}`}
            />
            {people.length > 1 && (
              <button
                type="button"
                onClick={() => setPeople(people.filter((_, i) => i !== index))}
                className="p-2 rounded-lg text-slate-400 hover:bg-slate-100 justify-self-end"
                aria-label="Togli persona"
              >
                <X className="w-4 h-4" />
              </button>
            )}
          </div>
        ))}
        <button
          type="button"
          onClick={() => setPeople([...people, { name: '', email: '' }])}
          className="inline-flex items-center gap-1.5 text-sm font-medium text-blue-600 hover:underline"
        >
          <Plus className="w-4 h-4" /> Aggiungi un'altra persona
        </button>
      </div>
      <p className="text-xs text-slate-500">
        Ognuno riceve un'email di invito con il link: entrando con Google con quell'indirizzo vede il calendario e può aggiungere eventi. Puoi invitare altre persone dopo.
      </p>
      {create.error && <p className="text-sm text-red-600">{errorMessage(create.error)}</p>}
      <button type="button" className="btn btn-primary w-full" disabled={!canSave || create.isPending} onClick={submit}>
        {create.isPending && <Loader2 className="w-4 h-4 mr-2 animate-spin" />}
        Crea calendario
      </button>
    </div>
  );
}

// ---------------------------------------------------------------------------
// One calendar
// ---------------------------------------------------------------------------

function CalendarView({ calendarId }: { calendarId: string }) {
  const location = useLocation();
  const { data: calendar, isLoading, error } = useSharedCalendar(calendarId);
  const today = todayKey();
  const [month, setMonth] = useState(() => startOfMonth(new Date()));
  const [selectedDate, setSelectedDate] = useState(today);
  const [sheet, setSheet] = useState<{ event?: SharedCalendarEventDTO; date: string } | null>(null);
  const [isPeopleOpen, setIsPeopleOpen] = useState(false);
  const [isSubscribeOpen, setIsSubscribeOpen] = useState(false);
  const [invites, setInvites] = useState<SharedCalendarInviteResultDTO[]>(
    () => (location.state as { invites?: SharedCalendarInviteResultDTO[] } | null)?.invites ?? []
  );

  const gridDays = useMemo(() => monthGridDays(month), [month]);
  const from = format(gridDays[0], 'yyyy-MM-dd');
  const to = format(gridDays[gridDays.length - 1], 'yyyy-MM-dd');
  const { data: events = [] } = useSharedCalendarEvents(calendar ? calendarId : undefined, from, to);
  const saveEvent = useSaveSharedCalendarEvent(calendarId);
  const deleteEvent = useDeleteSharedCalendarEvent(calendarId);

  useEffect(() => {
    if (calendar) rememberCalendar(calendar.id);
    else if (error) rememberCalendar(null);
  }, [calendar, error]);

  if (isLoading) {
    return <div className="flex justify-center py-16"><Loader2 className="w-6 h-6 animate-spin text-slate-400" /></div>;
  }
  if (error || !calendar) {
    return (
      <div className="card mx-auto max-w-xl text-center py-10">
        <CalendarDays className="w-8 h-8 mx-auto text-slate-300" />
        <p className="mt-3 font-medium text-slate-700">Calendario non disponibile</p>
        <p className="mt-1 text-sm text-slate-500">
          Forse non sei stato invitato con questo account Google, oppure il calendario è stato eliminato.
        </p>
      </div>
    );
  }

  const openNew = (date = selectedDate) => {
    saveEvent.reset();
    setSheet({ date });
  };
  const closeSheet = () => {
    setSheet(null);
    saveEvent.reset();
    deleteEvent.reset();
  };
  const dayEvents = events.filter((event) => eventOnDay(event, selectedDate));

  return (
    <div className="space-y-4">
      <CalendarHeader calendar={calendar} />

      {invites.map((invite) => (
        <InviteNotice
          key={invite.email}
          invite={invite}
          onClose={() => setInvites(invites.filter((i) => i.email !== invite.email))}
        />
      ))}

      <div className="space-y-4">
        <SharedMonthCalendar
          month={month}
          selectedDate={selectedDate}
          today={today}
          events={events}
          onMonthChange={setMonth}
          onSelectDate={(date) => {
            setSelectedDate(date);
            const day = parseISO(date);
            if (day < startOfMonth(month) || day > endOfMonth(month)) setMonth(startOfMonth(day));
          }}
          onOpenEvent={(event) => {
            saveEvent.reset();
            setSheet({ event, date: event.date });
          }}
          actions={
            <>
              <button
                type="button"
                onClick={() => setIsSubscribeOpen(true)}
                className="btn btn-secondary min-h-9 px-2.5 text-xs flex items-center gap-1.5"
                aria-label="Aggiungi al calendario del telefono"
                title="Aggiungi al calendario del telefono"
              >
                <Smartphone className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">Sul telefono</span>
              </button>
              <button
                type="button"
                onClick={() => setIsPeopleOpen(true)}
                className="btn btn-secondary min-h-9 px-2.5 text-xs flex items-center gap-1.5"
              >
                <Users className="w-3.5 h-3.5" />
                <span>Persone</span>
                <span className="rounded-full bg-slate-100 px-1.5 text-[10px] font-semibold text-slate-600">
                  {calendar.members.length}
                </span>
              </button>
              <button
                type="button"
                onClick={() => openNew()}
                className="btn btn-primary min-h-9 px-3 text-xs flex items-center gap-1.5"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Evento</span>
              </button>
            </>
          }
        />

        <DayAgenda
          date={selectedDate}
          events={dayEvents}
          onAdd={() => openNew()}
          onOpen={(event) => {
            saveEvent.reset();
            setSheet({ event, date: event.date });
          }}
        />
      </div>

      <EventSheet
        isOpen={sheet !== null}
        event={sheet?.event}
        defaultDate={sheet?.date ?? selectedDate}
        isSaving={saveEvent.isPending}
        isDeleting={deleteEvent.isPending}
        error={errorMessage(saveEvent.error) ?? errorMessage(deleteEvent.error)}
        onClose={closeSheet}
        onSave={(data) =>
          saveEvent.mutate(
            { eventId: sheet?.event?.id, data },
            {
              onSuccess: () => {
                closeSheet();
                setSelectedDate(data.date);
                setMonth(startOfMonth(parseISO(data.date)));
              },
            }
          )
        }
        onDelete={
          sheet?.event
            ? () => {
                if (window.confirm(`Eliminare "${sheet.event!.title}" per tutti?`)) {
                  deleteEvent.mutate(sheet.event!.id, { onSuccess: closeSheet });
                }
              }
            : undefined
        }
      />

      <PeopleSheet calendar={calendar} isOpen={isPeopleOpen} onClose={() => setIsPeopleOpen(false)} />
      <SubscribeSheet
        calendarId={calendar.id}
        calendarName={calendar.name}
        isOpen={isSubscribeOpen}
        onClose={() => setIsSubscribeOpen(false)}
      />
    </div>
  );
}

/** Calendar name, with a switcher to the other calendars and "new calendar" */
function CalendarHeader({ calendar }: { calendar: SharedCalendarDTO }) {
  const navigate = useNavigate();
  const { data: calendars = [] } = useSharedCalendars();
  const [isMenuOpen, setIsMenuOpen] = useState(false);
  const [isCreating, setIsCreating] = useState(false);
  const others = calendar.members.filter((m) => !m.isMe);

  return (
    <>
      <div className="flex items-center justify-between gap-3">
        <div className="relative min-w-0">
          <button
            type="button"
            onClick={() => setIsMenuOpen(!isMenuOpen)}
            className="flex items-center gap-1.5 rounded-lg -ml-1 px-1 py-0.5 hover:bg-slate-100 min-w-0"
            aria-expanded={isMenuOpen}
            aria-label="Cambia calendario"
          >
            <h2 className="text-lg sm:text-xl font-bold text-slate-900 truncate">{calendar.name}</h2>
            <ChevronDown className="w-4 h-4 shrink-0 text-slate-400" />
          </button>
          <p className="text-xs sm:text-sm text-slate-500 truncate">
            {others.length
              ? `Condiviso con ${others.map((m) => m.displayName).join(', ')}`
              : 'Solo tu, per ora: invita qualcuno da Persone'}
          </p>
          {isMenuOpen && (
            <>
              <div className="fixed inset-0 z-10" onClick={() => setIsMenuOpen(false)} />
              <div className="absolute left-0 mt-1 w-64 bg-white rounded-lg shadow-lg border border-slate-200 py-1 z-20">
                {calendars.map((c) => (
                  <button
                    key={c.id}
                    type="button"
                    onClick={() => {
                      setIsMenuOpen(false);
                      navigate(`/calendario/${c.id}`);
                    }}
                    className={cn(
                      'w-full px-4 py-2 text-left text-sm hover:bg-slate-50 flex items-center justify-between gap-2',
                      c.id === calendar.id && 'bg-slate-100 font-medium'
                    )}
                  >
                    <span className="truncate">{c.name}</span>
                    <span className="text-xs text-slate-400 shrink-0">{c.memberCount} persone</span>
                  </button>
                ))}
                <button
                  type="button"
                  onClick={() => {
                    setIsMenuOpen(false);
                    setIsCreating(true);
                  }}
                  className="w-full px-4 py-2 text-left text-sm text-blue-600 hover:bg-blue-50 flex items-center gap-2 border-t border-slate-100"
                >
                  <Plus className="w-4 h-4" /> Nuovo calendario
                </button>
              </div>
            </>
          )}
        </div>
      </div>
      {isCreating && (
        <div className="mx-auto max-w-xl">
          <CreateCalendarCard onCancel={() => setIsCreating(false)} />
        </div>
      )}
    </>
  );
}

function eventTime(event: SharedCalendarEventDTO): string {
  if (event.endDate) {
    const start = format(parseISO(event.date), 'd MMM', { locale: it });
    const end = format(parseISO(event.endDate), 'd MMM', { locale: it });
    return `${start}${event.startTime ? ` ${event.startTime}` : ''} → ${end}${event.endTime ? ` ${event.endTime}` : ''}`;
  }
  if (!event.startTime) return 'Tutto il giorno';
  return event.endTime ? `${event.startTime}–${event.endTime}` : event.startTime;
}

/** The selected day's events in full: time, who added them, notes */
function DayAgenda({
  date,
  events,
  onAdd,
  onOpen,
}: {
  date: string;
  events: SharedCalendarEventDTO[];
  onAdd: () => void;
  onOpen: (event: SharedCalendarEventDTO) => void;
}) {
  const holiday = italianHoliday(date);
  return (
    <section className="card p-4" aria-label="Eventi del giorno">
      <div className="flex items-center justify-between gap-2 mb-3">
        <div className="min-w-0">
          <h3 className="font-semibold text-slate-900 capitalize">
            {format(parseISO(date), 'EEEE d MMMM', { locale: it })}
          </h3>
          {holiday && (
            <p className="mt-0.5 inline-flex items-center gap-1.5 text-xs font-medium text-rose-600">
              <span className="w-1.5 h-1.5 rounded-full bg-rose-400" /> {holiday}
            </p>
          )}
        </div>
        <button
          type="button"
          onClick={onAdd}
          className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-100 hover:text-slate-700"
          aria-label="Aggiungi evento in questo giorno"
        >
          <Plus className="w-4 h-4" />
        </button>
      </div>
      {events.length === 0 ? (
        <p className="text-sm text-slate-500">
          Nessun evento.{' '}
          <button type="button" onClick={onAdd} className="font-medium text-blue-600 hover:underline">
            Aggiungine uno
          </button>
        </p>
      ) : (
        <ul className="space-y-2">
          {events.map((event) => (
            <li key={event.id}>
              <button
                type="button"
                onClick={() => onOpen(event)}
                className="w-full flex items-start gap-3 rounded-xl border border-slate-100 px-3 py-2.5 text-left hover:bg-slate-50"
              >
                <span className={cn('mt-1.5 w-2.5 h-2.5 rounded-full shrink-0', EVENT_COLORS[event.color].dot)} />
                <span className="min-w-0 flex-1">
                  <span className="block text-sm font-medium text-slate-900">{event.title}</span>
                  <span className="flex items-center gap-1 text-xs text-slate-500">
                    <Clock className="w-3 h-3" /> {eventTime(event)}
                    {event.createdByName && <> · {event.createdByName}</>}
                  </span>
                  {event.notes && (
                    <span className="mt-1 block whitespace-pre-line text-xs text-slate-600 line-clamp-3">{event.notes}</span>
                  )}
                </span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

// ---------------------------------------------------------------------------
// People: invites, email notifications, rename, delete or leave
// ---------------------------------------------------------------------------

function PeopleSheet({ calendar, isOpen, onClose }: { calendar: SharedCalendarDTO; isOpen: boolean; onClose: () => void }) {
  const navigate = useNavigate();
  const addMember = useAddSharedCalendarMember(calendar.id);
  const updateMember = useUpdateSharedCalendarMember(calendar.id);
  const removeMember = useRemoveSharedCalendarMember(calendar.id);
  const inviteMember = useInviteSharedCalendarMember(calendar.id);
  const rename = useRenameSharedCalendar(calendar.id);
  const deleteCalendar = useDeleteSharedCalendar();
  const [invite, setInvite] = useState<SharedCalendarInviteResultDTO | null>(null);
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [newName, setNewName] = useState<string | null>(null);
  const me = calendar.members.find((m) => m.isMe);

  const leaveOrDelete = () => {
    if (calendar.isOwner) {
      if (!window.confirm(`Eliminare "${calendar.name}" e tutti i suoi eventi, per tutti?`)) return;
      deleteCalendar.mutate(calendar.id, {
        onSuccess: () => {
          rememberCalendar(null);
          navigate('/calendario', { replace: true });
        },
      });
    } else if (me && window.confirm(`Uscire da "${calendar.name}"? Non vedrai più i suoi eventi.`)) {
      removeMember.mutate(me.id, {
        onSuccess: () => {
          rememberCalendar(null);
          navigate('/calendario', { replace: true });
        },
      });
    }
  };

  return (
    <Sheet isOpen={isOpen} onClose={onClose} title="Persone" subtitle={calendar.name} icon={<Users className="w-5 h-5" />}>
      <div className="space-y-4">
        {invite && <InviteNotice invite={invite} onClose={() => setInvite(null)} />}

        <div className="rounded-xl border border-slate-200 divide-y divide-slate-100">
          {calendar.members.map((member) => (
            <div key={member.id} className="flex items-center gap-3 px-3 py-2.5">
              <div className="min-w-0 flex-1">
                <p className="font-medium text-slate-900 text-sm">
                  {member.displayName}
                  {member.isMe && <span className="text-slate-400 font-normal"> (io)</span>}
                  {member.isOwner && (
                    <span className="ml-2 rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-medium text-slate-600">creatore</span>
                  )}
                </p>
                <p className="flex items-center gap-1 truncate text-xs text-slate-500">
                  <Mail className="w-3 h-3 shrink-0" /> <span className="truncate">{member.email}</span> ·{' '}
                  {member.hasJoined ? (
                    <span className="text-emerald-600 shrink-0">ha accesso</span>
                  ) : (
                    <span className="text-amber-600 shrink-0">invitato</span>
                  )}
                </p>
              </div>
              {!member.hasJoined && (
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
              {calendar.isOwner && !member.isOwner && (
                <button
                  type="button"
                  onClick={() => {
                    if (window.confirm(`Togliere ${member.displayName} dal calendario?`)) removeMember.mutate(member.id);
                  }}
                  className="p-2 rounded-lg text-slate-400 hover:bg-red-50 hover:text-red-600"
                  aria-label={`Rimuovi ${member.displayName}`}
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              )}
            </div>
          ))}
        </div>
        {(removeMember.error || inviteMember.error) && (
          <p className="text-sm text-red-600">{errorMessage(removeMember.error) ?? errorMessage(inviteMember.error)}</p>
        )}

        <div className="space-y-2">
          <h3 className="flex items-center gap-2 text-sm font-semibold text-slate-900"><UserPlus className="w-4 h-4" /> Invita</h3>
          <div className="grid gap-2 sm:grid-cols-2">
            <input className="input" value={name} onChange={(e) => setName(e.target.value)} placeholder="Nome" aria-label="Nome" />
            <input className="input" type="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="Email Google" aria-label="Email Google" />
          </div>
          {addMember.error && <p className="text-sm text-red-600">{errorMessage(addMember.error)}</p>}
          <button
            type="button"
            className="btn btn-primary w-full"
            disabled={!name.trim() || !email.trim() || addMember.isPending}
            onClick={() =>
              addMember.mutate(
                { displayName: name.trim(), email: email.trim() },
                {
                  onSuccess: (result) => {
                    setName('');
                    setEmail('');
                    setInvite(result.invite);
                  },
                }
              )
            }
          >
            {addMember.isPending && <Loader2 className="w-4 h-4 mr-2 animate-spin" />}
            Invia invito
          </button>
        </div>

        {me && (
          <label className="flex items-start gap-3 cursor-pointer rounded-xl border border-slate-200 px-3 py-2.5">
            <input
              type="checkbox"
              className="mt-1 h-4 w-4 rounded border-slate-300"
              checked={me.emailNotifications}
              disabled={updateMember.isPending}
              onChange={(e) => updateMember.mutate({ memberId: me.id, data: { emailNotifications: e.target.checked } })}
            />
            <span>
              <span className="block text-sm font-medium text-slate-900">Avvisami via email e sul telefono</span>
              <span className="block text-xs text-slate-500">
                Ricevi a {me.email} un invito di calendario per ogni evento aggiunto, modificato o annullato da altri: Google
                Calendar o il calendario dell'iPhone lo aggiungono e ti avvisano prima. La campanella in alto mostra comunque le novità.
              </span>
            </span>
          </label>
        )}

        <div className="space-y-2 border-t border-slate-100 pt-4">
          {newName === null ? (
            <button
              type="button"
              onClick={() => setNewName(calendar.name)}
              className="inline-flex items-center gap-1.5 text-sm font-medium text-slate-600 hover:text-slate-900"
            >
              <Pencil className="w-4 h-4" /> Rinomina calendario
            </button>
          ) : (
            <div className="flex gap-2">
              <input className="input" value={newName} onChange={(e) => setNewName(e.target.value)} aria-label="Nuovo nome" />
              <button
                type="button"
                className="btn btn-primary"
                disabled={!newName.trim() || rename.isPending}
                onClick={() => rename.mutate(newName.trim(), { onSuccess: () => setNewName(null) })}
              >
                Salva
              </button>
            </div>
          )}
          <button
            type="button"
            onClick={leaveOrDelete}
            className="flex items-center gap-1.5 text-sm font-medium text-red-600 hover:text-red-700"
          >
            {calendar.isOwner ? <Trash2 className="w-4 h-4" /> : <LogOut className="w-4 h-4" />}
            {calendar.isOwner ? 'Elimina calendario' : 'Esci dal calendario'}
          </button>
          {deleteCalendar.error && <p className="text-sm text-red-600">{errorMessage(deleteCalendar.error)}</p>}
        </div>
      </div>
    </Sheet>
  );
}
