import { useState } from 'react';
import { Copy, Mail, Send, X } from 'lucide-react';
import type { HomeInviteResultDTO, TricountInviteResultDTO } from '@budget/shared';
import { cn } from '../lib/utils';

/** What happened to an invitation email, with the link to share by hand if it didn't go out */
export function InviteNotice({
  invite,
  onClose,
}: {
  invite: TricountInviteResultDTO | HomeInviteResultDTO;
  onClose: () => void;
}) {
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
