import { useState } from 'react';
import { Eye, Loader2, Pencil, Phone, Plus, Send, Trash2, UserPlus } from 'lucide-react';
import {
  HOME_MAX_CONTACTS,
  HOME_OFFLINE_AFTER_CHOICES,
  type HomeContactDTO,
  type HomeInviteResultDTO,
  type HomeMonitorDTO,
} from '@budget/shared';
import {
  useRemoveHomeContact,
  useResendHomeInvite,
  useSaveHomeContact,
  useSendHomeTestEmail,
  useUpdateHomeMonitor,
} from '../../hooks/useHomeMonitorQueries';
import { InviteNotice } from '../InviteNotice';
import { cn } from '../../lib/utils';
import { Sheet } from '../kitchen/Sheet';

export function Toggle({
  label,
  hint,
  checked,
  disabled,
  onChange,
}: {
  label: string;
  hint?: string;
  checked: boolean;
  disabled?: boolean;
  onChange: (checked: boolean) => void;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      disabled={disabled}
      onClick={() => onChange(!checked)}
      className="flex min-h-11 w-full items-center justify-between gap-3 py-1.5 text-left disabled:opacity-60"
    >
      <span className="min-w-0">
        <span className="block text-sm text-slate-800">{label}</span>
        {hint && <span className="block text-xs text-slate-500">{hint}</span>}
      </span>
      <span className={cn('relative h-6 w-10 shrink-0 rounded-full transition-colors', checked ? 'bg-emerald-500' : 'bg-slate-300')}>
        <span className={cn('absolute left-0.5 top-0.5 h-5 w-5 rounded-full bg-white shadow transition-transform', checked && 'translate-x-4')} />
      </span>
    </button>
  );
}

export function AlertSettings({ home, hasAirConditioners }: { home: HomeMonitorDTO; hasAirConditioners: boolean }) {
  const update = useUpdateHomeMonitor();
  const test = useSendHomeTestEmail();
  const [editing, setEditing] = useState<HomeContactDTO | 'new' | null>(null);
  const [invite, setInvite] = useState<HomeInviteResultDTO | null>(null);

  return (
    <section className="card space-y-4" aria-labelledby="alert-settings">
      <div>
        <h3 id="alert-settings" className="font-semibold text-slate-900">Avvisi</h3>
        <p className="text-xs text-slate-500">
          Un’email quando qualcosa cade e una quando torna.
          {!home.hasUps &&
            ' Senza gruppo di continuità, chi riceve gli avvisi sulla corrente è avvisato anche quando la casa smette di rispondere.'}
        </p>
      </div>

      {!home.emailConfigured && (
        <p className="rounded-xl bg-amber-50 px-3 py-2 text-sm text-amber-900">
          L’invio delle email non è configurato sul server: per ora gli avvisi non partono.
        </p>
      )}

      <div>
        <p className="truncate text-xs font-medium text-slate-500">A te, {home.ownerEmail}</p>
        <Toggle
          label="Manca la corrente"
          checked={home.notifyPower}
          disabled={update.isPending}
          onChange={(notifyPower) => update.mutate({ notifyPower })}
        />
        <Toggle
          label="Internet non risponde"
          checked={home.notifyInternet}
          disabled={update.isPending}
          onChange={(notifyInternet) => update.mutate({ notifyInternet })}
        />
        <button
          type="button"
          onClick={() => test.mutate(undefined)}
          disabled={test.isPending || !home.emailConfigured}
          className="inline-flex min-h-9 items-center gap-1.5 text-sm font-medium text-blue-600 hover:underline disabled:opacity-50 disabled:no-underline"
        >
          {test.isPending ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Send className="w-3.5 h-3.5" />}
          Mandami un’email di prova
        </button>
        <TestResult test={test} />
      </div>

      <div className="border-t border-slate-100 pt-3">
        <p className="text-sm font-medium text-slate-800">Persone e accesso</p>
        <p className="text-xs text-slate-500">
          Riceve gli avvisi per email. Se metti il telefono, lo chiami da qui con un tocco. Con la sua email Google può anche
          vedere questa pagina.
        </p>
        {invite && (
          <div className="mt-2">
            <InviteNotice invite={invite} onClose={() => setInvite(null)} />
          </div>
        )}
        {home.contacts.length > 0 && (
          <ul className="mt-2 space-y-2">
            {home.contacts.map((c) => (
              <li key={c.id} className="flex items-center gap-1 rounded-xl bg-slate-50 py-1.5 pl-3 pr-1.5">
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-medium text-slate-900">{c.name}</p>
                  <p className="truncate text-xs text-slate-500">{[c.phone, c.email].filter(Boolean).join(' · ')}</p>
                  {c.pageAccess && (
                    <p className="mt-0.5 flex items-center gap-1 text-xs font-medium text-sky-700">
                      <Eye className="w-3 h-3 shrink-0" />
                      <span className="truncate">
                        {c.canControlAc && hasAirConditioners ? 'Vede la pagina, usa il clima' : 'Vede la pagina'}
                      </span>
                    </p>
                  )}
                </div>
                {c.phone && (
                  <a
                    href={`tel:${c.phone.replace(/[^\d+]/g, '')}`}
                    className="rounded-lg p-2.5 text-emerald-600 hover:bg-emerald-50"
                    aria-label={`Chiama ${c.name}`}
                  >
                    <Phone className="w-4 h-4" />
                  </a>
                )}
                <button
                  type="button"
                  onClick={() => setEditing(c)}
                  className="rounded-lg p-2.5 text-slate-500 hover:bg-slate-200"
                  aria-label={`Modifica ${c.name}`}
                >
                  <Pencil className="w-4 h-4" />
                </button>
              </li>
            ))}
          </ul>
        )}
        {home.contacts.length < HOME_MAX_CONTACTS && (
          <button
            type="button"
            onClick={() => setEditing('new')}
            className="mt-2 inline-flex min-h-9 items-center gap-1.5 text-sm font-medium text-blue-600 hover:underline"
          >
            <Plus className="w-4 h-4" /> Aggiungi una persona
          </button>
        )}
      </div>

      <div className="border-t border-slate-100 pt-3">
        <Toggle
          label="Metti in pausa gli avvisi"
          hint="Utile se stacchi la corrente apposta. Lo storico continua."
          checked={home.alertsPaused}
          disabled={update.isPending}
          onChange={(alertsPaused) => update.mutate({ alertsPaused })}
        />
        <label className="mt-1 flex min-h-11 items-center justify-between gap-3">
          <span>
            <span className="block text-sm text-slate-800">Avvisa dopo</span>
            <span className="block text-xs text-slate-500">Di silenzio delle prese. Più alto, meno falsi allarmi.</span>
          </span>
          <select
            className="input w-28 shrink-0 bg-white"
            value={home.offlineAfterMinutes}
            disabled={update.isPending}
            onChange={(e) => update.mutate({ offlineAfterMinutes: Number(e.target.value) })}
          >
            {HOME_OFFLINE_AFTER_CHOICES.map((minutes) => (
              <option key={minutes} value={minutes}>{minutes} min</option>
            ))}
          </select>
        </label>
        {update.error && <p className="text-sm text-red-600">{update.error.message}</p>}
      </div>

      {editing && (
        <ContactSheet
          contact={editing === 'new' ? undefined : editing}
          emailConfigured={home.emailConfigured}
          hasAirConditioners={hasAirConditioners}
          onInvite={setInvite}
          onClose={() => setEditing(null)}
        />
      )}
    </section>
  );
}

function TestResult({ test }: { test: ReturnType<typeof useSendHomeTestEmail> }) {
  if (test.error) return <p className="text-xs text-red-600">{test.error.message}</p>;
  if (!test.data) return null;
  return test.data.status === 'SENT' ? (
    <p className="text-xs text-emerald-700">Inviata a {test.data.to}. Se non la vedi, guarda nello spam.</p>
  ) : (
    <p className="text-xs text-red-600">Email non inviata. {test.data.error}</p>
  );
}

function ContactSheet({
  contact,
  emailConfigured,
  hasAirConditioners,
  onInvite,
  onClose,
}: {
  contact?: HomeContactDTO;
  emailConfigured: boolean;
  hasAirConditioners: boolean;
  onInvite: (invite: HomeInviteResultDTO) => void;
  onClose: () => void;
}) {
  const [name, setName] = useState(contact?.name ?? '');
  const [phone, setPhone] = useState(contact?.phone ?? '');
  const [email, setEmail] = useState(contact?.email ?? '');
  const [notifyPower, setNotifyPower] = useState(contact?.notifyPower ?? true);
  const [notifyInternet, setNotifyInternet] = useState(contact?.notifyInternet ?? false);
  const [pageAccess, setPageAccess] = useState(contact?.pageAccess ?? false);
  const [canControlAc, setCanControlAc] = useState(contact?.canControlAc ?? false);
  const save = useSaveHomeContact();
  const remove = useRemoveHomeContact();
  const resend = useResendHomeInvite();
  const test = useSendHomeTestEmail();
  const phoneOk = !phone.trim() || /^\+?[\d\s().-]{5,25}$/.test(phone.trim());
  const canSave = Boolean(name.trim() && (phone.trim() || email.trim()) && phoneOk) && !save.isPending;
  const error = save.error ?? remove.error ?? resend.error;
  const hasEmail = Boolean(email.trim());

  return (
    <Sheet
      isOpen
      onClose={onClose}
      title={contact ? contact.name : 'Aggiungi una persona'}
      subtitle="Avvisi, telefono e accesso alla pagina"
      icon={<UserPlus className="w-5 h-5" />}
      footer={
        <div className="flex items-center justify-between gap-2">
          {contact ? (
            <button
              type="button"
              disabled={remove.isPending}
              onClick={() => {
                if (window.confirm(`Togliere ${contact.name}?`)) remove.mutate(contact.id, { onSuccess: onClose });
              }}
              className="inline-flex min-h-10 items-center gap-1.5 rounded-lg px-2 text-sm font-medium text-red-600 hover:bg-red-50"
            >
              <Trash2 className="w-4 h-4" /> Togli
            </button>
          ) : (
            <span />
          )}
          <button type="submit" form="home-contact" className="btn btn-primary" disabled={!canSave}>
            Salva
          </button>
        </div>
      }
    >
      <form
        id="home-contact"
        className="space-y-3"
        onSubmit={(e) => {
          e.preventDefault();
          if (!canSave) return;
          save.mutate(
            {
              id: contact?.id,
              data: {
                name: name.trim(),
                phone: phone.trim() || null,
                email: email.trim() || null,
                notifyPower,
                notifyInternet,
                pageAccess: hasEmail && pageAccess,
                canControlAc: hasEmail && pageAccess && canControlAc,
              },
            },
            {
              onSuccess: (saved) => {
                if (saved.invite) onInvite(saved.invite);
                onClose();
              },
            }
          );
        }}
      >
        <div>
          <label className="label" htmlFor="hc-name">Nome</label>
          <input id="hc-name" className="input" value={name} maxLength={60} onChange={(e) => setName(e.target.value)} />
        </div>
        <div>
          <label className="label" htmlFor="hc-phone">Telefono</label>
          <input
            id="hc-phone"
            className="input"
            type="tel"
            value={phone}
            onChange={(e) => setPhone(e.target.value)}
            placeholder="+39 333 1234567"
            aria-invalid={!phoneOk}
          />
          {!phoneOk && <p className="mt-1 text-xs text-red-600">Scrivi solo il numero, es. +39 333 1234567.</p>}
        </div>
        <div>
          <label className="label" htmlFor="hc-email">Email</label>
          <input
            id="hc-email"
            className="input"
            type="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder="nome@esempio.it"
          />
          <p className="mt-1 text-xs text-slate-500">Basta uno dei due: il telefono per chiamare, l’email per gli avvisi automatici.</p>
        </div>
        {email.trim() && (
          <div className="border-t border-slate-100 pt-2">
            <Toggle label="Avvisa se manca la corrente" checked={notifyPower} onChange={setNotifyPower} />
            <Toggle label="Avvisa se cade internet" checked={notifyInternet} onChange={setNotifyInternet} />
            {contact?.email && emailConfigured && contact.email === email.trim() && (
              <button
                type="button"
                onClick={() => test.mutate(contact.id)}
                disabled={test.isPending}
                className="inline-flex min-h-9 items-center gap-1.5 text-sm font-medium text-blue-600 hover:underline disabled:opacity-50"
              >
                <Send className="w-3.5 h-3.5" /> Manda un’email di prova
              </button>
            )}
            <TestResult test={test} />
          </div>
        )}
        <div className="border-t border-slate-100 pt-2">
          <Toggle
            label="Può vedere questa pagina"
            hint={
              hasEmail
                ? 'Entra con “Accedi con Google” usando questa email. Vede stato, storico e condizionatori, non le impostazioni.'
                : 'Serve l’email del suo account Google.'
            }
            checked={hasEmail && pageAccess}
            disabled={!hasEmail}
            onChange={setPageAccess}
          />
          {hasEmail && pageAccess && hasAirConditioners && (
            <Toggle
              label="Può comandare i condizionatori"
              hint="Accendere, spegnere, cambiare modalità e temperatura."
              checked={canControlAc}
              onChange={setCanControlAc}
            />
          )}
          {contact?.pageAccess && contact.email === email.trim() && pageAccess ? (
            <button
              type="button"
              onClick={() =>
                resend.mutate(contact.id, {
                  onSuccess: (result) => {
                    onInvite(result);
                    onClose();
                  },
                })
              }
              disabled={resend.isPending}
              className="inline-flex min-h-9 items-center gap-1.5 text-sm font-medium text-blue-600 hover:underline disabled:opacity-50"
            >
              {resend.isPending ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Send className="w-3.5 h-3.5" />}
              Manda di nuovo l’invito
            </button>
          ) : (
            hasEmail &&
            pageAccess && <p className="text-xs text-slate-500">Quando salvi gli mando un’email con il link alla pagina.</p>
          )}
        </div>
        {error && <p className="text-sm text-red-600">{error.message}</p>}
      </form>
    </Sheet>
  );
}
