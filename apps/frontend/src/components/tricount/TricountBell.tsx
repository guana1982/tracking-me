import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Bell, ArrowRightLeft, Receipt } from 'lucide-react';
import { formatDistanceToNow } from 'date-fns';
import { it } from 'date-fns/locale';
import type { TricountNotificationDTO } from '@budget/shared';
import { cn, formatCurrency } from '../../lib/utils';
import { useMarkTricountNotificationsSeen, useTricountNotifications } from '../../hooks/useTricountQueries';

function describe(n: TricountNotificationDTO): string {
  return n.kind === 'TRANSFER'
    ? `${n.authorName} ha registrato un rimborso da ${n.payerName} a ${n.transferToName}`
    : `${n.authorName} ha aggiunto ${n.label}`;
}

/** Header bell: count of expenses and reimbursements others added since you last opened each group */
export function TricountBell() {
  const [isOpen, setIsOpen] = useState(false);
  const navigate = useNavigate();
  const { data } = useTricountNotifications();
  const markSeen = useMarkTricountNotificationsSeen();
  const unread = data?.unreadCount ?? 0;
  const items = data?.items ?? [];

  const open = (n: TricountNotificationDTO) => {
    setIsOpen(false);
    navigate(`/tricount/${encodeURIComponent(n.groupId)}`);
  };

  return (
    <div className="relative">
      <button
        onClick={() => setIsOpen(!isOpen)}
        aria-label={unread ? `Novità Tricount: ${unread} da leggere` : 'Novità Tricount'}
        className="relative p-2 rounded-lg text-slate-600 hover:bg-slate-100 transition-colors"
      >
        <Bell className="w-5 h-5" />
        {unread > 0 && (
          <span className="absolute -top-0.5 -right-0.5 min-w-[18px] h-[18px] px-1 rounded-full bg-red-500 text-white text-[10px] font-bold leading-[18px] text-center">
            {unread > 99 ? '99+' : unread}
          </span>
        )}
      </button>

      {isOpen && (
        <>
          <div className="fixed inset-0 z-10" onClick={() => setIsOpen(false)} />
          <div className="absolute right-0 mt-2 w-80 max-w-[calc(100vw-1.5rem)] bg-white rounded-lg shadow-lg border border-slate-200 z-20">
            <div className="flex items-center justify-between px-4 py-3 border-b border-slate-100">
              <p className="text-sm font-semibold text-slate-900">Novità Tricount</p>
              {unread > 0 && (
                <button
                  onClick={() => markSeen.mutate(undefined)}
                  disabled={markSeen.isPending}
                  className="text-xs font-medium text-blue-600 hover:text-blue-700 disabled:opacity-50"
                >
                  Segna tutto come letto
                </button>
              )}
            </div>
            {items.length === 0 ? (
              <p className="px-4 py-6 text-sm text-slate-500 text-center">
                Nessuna novità. Qui vedrai le spese e i rimborsi aggiunti dagli altri nei tuoi gruppi.
              </p>
            ) : (
              <ul className="max-h-96 overflow-y-auto divide-y divide-slate-100">
                {items.map((n) => {
                  const Icon = n.kind === 'TRANSFER' ? ArrowRightLeft : Receipt;
                  return (
                    <li key={n.entryId}>
                      <button
                        onClick={() => open(n)}
                        className={cn(
                          'w-full flex items-start gap-3 px-4 py-3 text-left hover:bg-slate-50',
                          n.unread && 'bg-blue-50/60'
                        )}
                      >
                        <Icon className="w-4 h-4 mt-0.5 shrink-0 text-slate-400" />
                        <span className="flex-1 min-w-0">
                          <span className={cn('block text-sm text-slate-800', n.unread && 'font-semibold')}>
                            {describe(n)} · {formatCurrency(n.amount)}
                          </span>
                          <span className="block text-xs text-slate-500 truncate">
                            {n.groupName} · {formatDistanceToNow(new Date(n.createdAt), { addSuffix: true, locale: it })}
                          </span>
                        </span>
                        {n.unread && <span className="mt-1.5 w-2 h-2 shrink-0 rounded-full bg-blue-500" />}
                      </button>
                    </li>
                  );
                })}
              </ul>
            )}
          </div>
        </>
      )}
    </div>
  );
}
