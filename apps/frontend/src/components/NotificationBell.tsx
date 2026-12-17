import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Bell, ArrowRightLeft, CalendarDays, CalendarPlus, FolderPlus, Receipt } from 'lucide-react';
import { format, formatDistanceToNow, parseISO } from 'date-fns';
import { it } from 'date-fns/locale';
import type {
  SharedCalendarNotificationDTO,
  SharedSpaceNotificationDTO,
  TricountNotificationDTO,
} from '@budget/shared';
import { cn, formatCurrency } from '../lib/utils';
import { useMarkTricountNotificationsSeen, useTricountNotifications } from '../hooks/useTricountQueries';
import {
  useMarkSharedCalendarNotificationsSeen,
  useSharedCalendarNotifications,
} from '../hooks/useSharedCalendarQueries';
import { useMarkSharedSpaceNotificationsSeen, useSharedSpaceNotifications } from '../hooks/useSharedSpaceQueries';
import { NODE_ICONS } from './spaces/SpaceTree';

type Item =
  | { source: 'tricount'; key: string; createdAt: string; unread: boolean; data: TricountNotificationDTO }
  | { source: 'calendar'; key: string; createdAt: string; unread: boolean; data: SharedCalendarNotificationDTO }
  | { source: 'space'; key: string; createdAt: string; unread: boolean; data: SharedSpaceNotificationDTO };

const NODE_WORDS = { FOLDER: 'la cartella', NOTE: 'la nota', TODO: 'la lista', FILE: 'il file' } as const;

function describeSpace(n: SharedSpaceNotificationDTO): string {
  if (n.kind === 'INVITE') return `${n.authorName} ti ha invitato a uno spazio condiviso`;
  return `${n.authorName} ha aggiunto ${n.nodeType ? NODE_WORDS[n.nodeType] : ''} ${n.name ?? ''}`.replace(/\s+/g, ' ').trim();
}

function describeItem(item: Item): string {
  if (item.source === 'tricount') return describeTricount(item.data);
  if (item.source === 'calendar') return describeCalendar(item.data);
  return describeSpace(item.data);
}

function itemLink(item: Item): string {
  if (item.source === 'tricount') return `/tricount/${encodeURIComponent(item.data.groupId)}`;
  if (item.source === 'calendar') return `/calendario/${encodeURIComponent(item.data.calendarId)}`;
  const base = `/condivisi/${encodeURIComponent(item.data.spaceId)}`;
  return item.data.kind === 'NODE' ? `${base}/${encodeURIComponent(item.data.id)}` : base;
}

function itemWhere(item: Item): string {
  if (item.source === 'tricount') return item.data.groupName;
  if (item.source === 'calendar') return item.data.calendarName;
  return item.data.spaceName;
}

function itemIcon(item: Item) {
  if (item.source === 'tricount') return item.data.kind === 'TRANSFER' ? ArrowRightLeft : Receipt;
  if (item.source === 'calendar') return item.data.kind === 'INVITE' ? CalendarPlus : CalendarDays;
  return item.data.kind === 'INVITE' || !item.data.nodeType ? FolderPlus : NODE_ICONS[item.data.nodeType];
}

function describeTricount(n: TricountNotificationDTO): string {
  const text =
    n.kind === 'TRANSFER'
      ? `${n.authorName} ha registrato un rimborso da ${n.payerName} a ${n.transferToName}`
      : `${n.authorName} ha aggiunto ${n.label}`;
  return `${text} · ${formatCurrency(n.amount)}`;
}

function describeCalendar(n: SharedCalendarNotificationDTO): string {
  if (n.kind === 'INVITE') return `${n.authorName} ti ha invitato al calendario`;
  const day = n.date ? format(parseISO(n.date), 'EEE d MMM', { locale: it }) : '';
  return `${n.authorName} ha aggiunto ${n.title} · ${day}${n.startTime ? ` ${n.startTime}` : ''}`;
}

/** Header bell: news from Tricount groups, shared calendars and shared spaces since you last opened each one */
export function NotificationBell() {
  const [isOpen, setIsOpen] = useState(false);
  const navigate = useNavigate();
  const tricount = useTricountNotifications();
  const calendar = useSharedCalendarNotifications();
  const markTricountSeen = useMarkTricountNotificationsSeen();
  const markCalendarSeen = useMarkSharedCalendarNotificationsSeen();
  const spaces = useSharedSpaceNotifications();
  const markSpacesSeen = useMarkSharedSpaceNotificationsSeen();
  const unread = (tricount.data?.unreadCount ?? 0) + (calendar.data?.unreadCount ?? 0) + (spaces.data?.unreadCount ?? 0);

  const items: Item[] = [
    ...(tricount.data?.items ?? []).map(
      (data): Item => ({ source: 'tricount', key: `t-${data.entryId}`, createdAt: data.createdAt, unread: data.unread, data })
    ),
    ...(calendar.data?.items ?? []).map(
      (data): Item => ({ source: 'calendar', key: `c-${data.kind}-${data.id}`, createdAt: data.createdAt, unread: data.unread, data })
    ),
    ...(spaces.data?.items ?? []).map(
      (data): Item => ({ source: 'space', key: `s-${data.kind}-${data.id}`, createdAt: data.createdAt, unread: data.unread, data })
    ),
  ].sort((a, b) => b.createdAt.localeCompare(a.createdAt));

  const open = (item: Item) => {
    setIsOpen(false);
    navigate(itemLink(item));
  };

  const markAll = () => {
    if (tricount.data?.unreadCount) markTricountSeen.mutate(undefined);
    if (calendar.data?.unreadCount) markCalendarSeen.mutate(undefined);
    if (spaces.data?.unreadCount) markSpacesSeen.mutate(undefined);
  };

  return (
    <div className="relative">
      <button
        onClick={() => setIsOpen(!isOpen)}
        aria-label={unread ? `Novità: ${unread} da leggere` : 'Novità'}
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
              <p className="text-sm font-semibold text-slate-900">Novità</p>
              {unread > 0 && (
                <button
                  onClick={markAll}
                  disabled={markTricountSeen.isPending || markCalendarSeen.isPending || markSpacesSeen.isPending}
                  className="text-xs font-medium text-blue-600 hover:text-blue-700 disabled:opacity-50"
                >
                  Segna tutto come letto
                </button>
              )}
            </div>
            {items.length === 0 ? (
              <p className="px-4 py-6 text-sm text-slate-500 text-center">
                Nessuna novità. Qui vedrai spese Tricount, eventi dei calendari e cartelle, note, liste e file condivisi aggiunti dagli altri.
              </p>
            ) : (
              <ul className="max-h-96 overflow-y-auto divide-y divide-slate-100">
                {items.map((item) => {
                  const Icon = itemIcon(item);
                  const where = itemWhere(item);
                  return (
                    <li key={item.key}>
                      <button
                        onClick={() => open(item)}
                        className={cn(
                          'w-full flex items-start gap-3 px-4 py-3 text-left hover:bg-slate-50',
                          item.unread && 'bg-blue-50/60'
                        )}
                      >
                        <Icon className="w-4 h-4 mt-0.5 shrink-0 text-slate-400" />
                        <span className="flex-1 min-w-0">
                          <span className={cn('block text-sm text-slate-800', item.unread && 'font-semibold')}>
                            {describeItem(item)}
                          </span>
                          <span className="block text-xs text-slate-500 truncate">
                            {where} · {formatDistanceToNow(new Date(item.createdAt), { addSuffix: true, locale: it })}
                          </span>
                        </span>
                        {item.unread && <span className="mt-1.5 w-2 h-2 shrink-0 rounded-full bg-blue-500" />}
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
