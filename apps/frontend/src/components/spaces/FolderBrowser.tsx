import { useMemo, useState } from 'react';
import { format, formatDistanceToNow, isToday, isYesterday } from 'date-fns';
import { it } from 'date-fns/locale';
import { Clock, Download, Folder, FolderOpen, FolderPlus, MoreHorizontal, Search, Upload, X } from 'lucide-react';
import type { SharedSpaceNodeDTO, SharedSpaceNodeType } from '@budget/shared';
import { formatSharedSpaceBytes, sharedSpaceAncestors } from '@budget/shared';
import { childrenOf, NODE_ICON_COLORS, NODE_ICONS, nodeIcon, sortNodes } from './SpaceTree';
import { NODE_LABELS } from './NodeSheets';
import type { NodeDnd } from './useNodeDnd';
import { cn } from '../../lib/utils';

/** The pills over the list: a type, or the latest things in the whole space */
export type BrowserFilter = 'ALL' | 'FILE' | 'NOTE' | 'TODO' | 'RECENT';
const FILTERS: { id: BrowserFilter; label: string }[] = [
  { id: 'ALL', label: 'Tutti' },
  { id: 'FILE', label: 'File' },
  { id: 'NOTE', label: 'Note' },
  { id: 'TODO', label: 'Liste' },
  { id: 'RECENT', label: 'Recenti' },
];
const RECENT_LIMIT = 30;
const NEW_TYPES = ['FOLDER', 'NOTE', 'TODO', 'FILE'] as const;

/** Soft tiles behind each kind's icon, matching the icon colours */
const ICON_TILES: Record<SharedSpaceNodeType, string> = {
  FOLDER: 'bg-amber-50',
  NOTE: 'bg-sky-50',
  TODO: 'bg-emerald-50',
  FILE: 'bg-violet-50',
};

type SortKey = 'name' | 'date';

const shortDate = (iso: string) => {
  const date = new Date(iso);
  if (isToday(date)) return `oggi, ${format(date, 'HH:mm')}`;
  if (isYesterday(date)) return `ieri, ${format(date, 'HH:mm')}`;
  return format(date, date.getFullYear() === new Date().getFullYear() ? 'd MMM' : 'd MMM yyyy', { locale: it });
};

/** What goes in the "Dimensione" column: bytes for files, progress for lists */
function sizeOf(node: SharedSpaceNodeDTO): string {
  if (node.type === 'FILE') return node.fileSize !== null ? formatSharedSpaceBytes(node.fileSize) : '—';
  if (node.type === 'TODO') {
    if (!node.todoTotal) return 'vuota';
    return node.todoOpen ? `${node.todoTotal - node.todoOpen}/${node.todoTotal} fatte` : 'tutto fatto';
  }
  return '—';
}

const folderCount = (nodes: SharedSpaceNodeDTO[], folderId: string) => {
  const count = nodes.filter((n) => n.parentId === folderId).length;
  return count ? `${count} ${count === 1 ? 'elemento' : 'elementi'}` : 'vuota';
};

/** Where an item lives, for the lists that mix folders (search, recent) */
const locationOf = (nodes: SharedSpaceNodeDTO[], node: SharedSpaceNodeDTO, spaceName: string) => {
  const path = sharedSpaceAncestors(nodes, node.id);
  return path.length ? path.map((f) => f.name).join(' › ') : spaceName;
};

interface FolderBrowserProps {
  nodes: SharedSpaceNodeDTO[];
  folderId: string | null;
  spaceName: string;
  filter: BrowserFilter;
  onFilter: (filter: BrowserFilter) => void;
  onOpen: (nodeId: string) => void;
  onEdit: (node: SharedSpaceNodeDTO) => void;
  /** A file as itself, a folder as a .zip */
  onDownload: (node: SharedSpaceNodeDTO) => void;
  onCreate: (type: SharedSpaceNodeType) => void;
  dnd: NodeDnd;
}

/**
 * A folder (or the top level): type pills, search and "Carica" on top, the
 * sub-folders as big cards, then everything else in a table with who added
 * it, when, and how big. "Recenti" and a search look through the whole space.
 */
export function FolderBrowser({ nodes, folderId, spaceName, filter, onFilter, onOpen, onEdit, onDownload, onCreate, dnd }: FolderBrowserProps) {
  const [query, setQuery] = useState('');
  const [sort, setSort] = useState<SortKey>('name');
  const searching = query.trim().length > 0;
  const acrossSpace = searching || filter === 'RECENT';

  const folders = acrossSpace || (filter !== 'ALL') ? [] : childrenOf(nodes, folderId).filter((n) => n.type === 'FOLDER');

  const rows = useMemo(() => {
    let list: SharedSpaceNodeDTO[];
    if (searching) {
      const q = query.trim().toLocaleLowerCase('it');
      list = nodes.filter((n) => n.name.toLocaleLowerCase('it').includes(q));
      if (filter !== 'ALL' && filter !== 'RECENT') list = list.filter((n) => n.type === filter);
    } else if (filter === 'RECENT') {
      return [...nodes]
        .filter((n) => n.type !== 'FOLDER')
        .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))
        .slice(0, RECENT_LIMIT);
    } else {
      list = childrenOf(nodes, folderId).filter((n) => n.type !== 'FOLDER' && (filter === 'ALL' || n.type === filter));
    }
    return sort === 'date' ? [...list].sort((a, b) => b.updatedAt.localeCompare(a.updatedAt)) : sortNodes(list);
  }, [nodes, folderId, filter, query, searching, sort]);

  const isEmptyFolder = !acrossSpace && filter === 'ALL' && childrenOf(nodes, folderId).length === 0;
  const title = searching
    ? `Risultati per "${query.trim()}"`
    : filter === 'RECENT'
      ? 'Modificati di recente'
      : filter === 'ALL'
        ? 'Contenuti'
        : FILTERS.find((f) => f.id === filter)!.label;

  return (
    <div className="space-y-4">
      {/* Pills, search, upload */}
      <div className="flex flex-col gap-3 lg:flex-row lg:items-center">
        <div className="-mx-1 flex gap-1.5 overflow-x-auto px-1 pb-0.5 lg:flex-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden" role="tablist" aria-label="Mostra">
          {FILTERS.map((f) => (
            <button
              key={f.id}
              type="button"
              role="tab"
              aria-selected={filter === f.id}
              onClick={() => onFilter(f.id)}
              className={cn(
                'flex shrink-0 items-center gap-1.5 rounded-full px-4 py-1.5 text-sm font-medium transition-colors',
                filter === f.id ? 'bg-slate-900 text-white' : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
              )}
            >
              {f.id === 'RECENT' && <Clock className="w-3.5 h-3.5" />}
              {f.label}
            </button>
          ))}
        </div>
        <div className="flex gap-2">
          <label className="relative min-w-0 flex-1 lg:w-64 lg:flex-none">
            <Search className="pointer-events-none absolute left-3 top-1/2 w-4 h-4 -translate-y-1/2 text-slate-400" />
            <input
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Cerca nello spazio"
              aria-label="Cerca nello spazio"
              className="h-10 w-full rounded-full border-0 bg-slate-100 pl-9 pr-9 text-sm text-slate-900 placeholder:text-slate-400 focus:bg-white focus:ring-2 focus:ring-slate-300 [&::-webkit-search-cancel-button]:hidden"
            />
            {searching && (
              <button
                type="button"
                onClick={() => setQuery('')}
                className="absolute right-2 top-1/2 -translate-y-1/2 rounded-full p-1 text-slate-400 hover:bg-slate-200 hover:text-slate-600"
                aria-label="Cancella la ricerca"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </label>
          <button
            type="button"
            onClick={() => onCreate('FILE')}
            className="flex h-10 shrink-0 items-center gap-2 rounded-full bg-slate-900 px-4 text-sm font-semibold text-white shadow-sm hover:bg-slate-800"
          >
            <Upload className="w-4 h-4" />
            Carica
          </button>
        </div>
      </div>

      {isEmptyFolder ? (
        <EmptyFolder isRoot={!folderId} onCreate={onCreate} />
      ) : (
        <>
          {/* Sub-folders as cards (on a phone they are links in the "Dove sei" trail instead) */}
          {folders.length > 0 && (
            <div className="hidden gap-3 md:grid md:grid-cols-3 xl:grid-cols-4">
              {folders.map((folder) => (
                <div
                  key={folder.id}
                  {...dnd.dragProps(folder)}
                  {...dnd.dropProps(folder.id)}
                  className={cn(
                    'group relative rounded-2xl border border-slate-200 bg-white transition hover:border-amber-300 hover:shadow-md',
                    dnd.draggingId === folder.id && 'opacity-40',
                    dnd.isOver(folder.id) && 'border-violet-400 bg-violet-50 ring-2 ring-violet-400'
                  )}
                >
                  <button type="button" onClick={() => onOpen(folder.id)} className="block w-full p-3 sm:p-4 text-left">
                    <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-amber-50">
                      {dnd.isOver(folder.id) ? (
                        <FolderOpen className="w-5 h-5 text-amber-500" />
                      ) : (
                        <Folder className="w-5 h-5 text-amber-500" />
                      )}
                    </span>
                    <span className="mt-2 sm:mt-3 block truncate pr-14 text-sm font-semibold text-slate-900">{folder.name}</span>
                    <span className="block text-xs text-slate-500">{folderCount(nodes, folder.id)}</span>
                  </button>
<div className="absolute right-2 top-2 flex">
                  <button
                    type="button"
                    onClick={() => onDownload(folder)}
                    className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
                    aria-label={`Scarica ${folder.name}`}
                    title="Scarica"
                  >
                    <Download className="w-4 h-4" />
                  </button>
                  <button
                    type="button"
                    onClick={() => onEdit(folder)}
                    className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
                    aria-label={`Rinomina, sposta o elimina ${folder.name}`}
                    title="Rinomina, sposta o elimina"
                  >
                    <MoreHorizontal className="w-4 h-4" />
                  </button>
                  </div>
                </div>
              ))}
              <button
                type="button"
                onClick={() => onCreate('FOLDER')}
                className="hidden min-h-[7.5rem] sm:flex flex-col items-center justify-center gap-1.5 rounded-2xl border-2 border-dashed border-slate-200 text-sm font-medium text-slate-500 hover:border-slate-300 hover:bg-slate-50 hover:text-slate-700"
              >
                <FolderPlus className="w-5 h-5" />
                Nuova cartella
              </button>
            </div>
          )}

          {/* Everything else */}
          <div className="rounded-2xl bg-slate-50 p-2 sm:p-3">
            <div className="flex items-center justify-between gap-2 px-2 pb-2 pt-1">
              <h3 className="truncate text-sm font-semibold text-slate-900">{title}</h3>
              {filter !== 'RECENT' && rows.length > 1 && (
                <button
                  type="button"
                  onClick={() => setSort(sort === 'name' ? 'date' : 'name')}
                  className="shrink-0 rounded-lg px-2 py-1 text-xs text-slate-500 hover:bg-white hover:text-slate-700"
                >
                  Ordinati per {sort === 'name' ? 'nome' : 'data'}
                </button>
              )}
            </div>
            {rows.length === 0 ? (
              <p className="px-2 pb-6 pt-4 text-center text-sm text-slate-500">
                {searching ? 'Nessun risultato.' : filter === 'ALL' ? 'Qui ci sono solo cartelle.' : `Nessun elemento di questo tipo qui.`}
              </p>
            ) : (
              <>
                <div className="hidden grid-cols-[minmax(0,1fr)_9rem_7rem_6.5rem_4.5rem] gap-3 px-3 pb-1.5 text-xs font-medium text-slate-400 md:grid">
                  <span>Nome</span>
                  <span>Aggiunto da</span>
                  <span>Modificato</span>
                  <span>Dimensione</span>
                  <span />
                </div>
                <ul className="space-y-1">
                  {rows.map((node) => (
                    <Row
                      key={node.id}
                      node={node}
                      where={acrossSpace ? locationOf(nodes, node, spaceName) : null}
                      onOpen={onOpen}
                      onEdit={onEdit}
                      onDownload={onDownload}
                      dnd={dnd}
                    />
                  ))}
                </ul>
              </>
            )}
          </div>
        </>
      )}
    </div>
  );
}

function Row({
  node,
  where,
  onOpen,
  onEdit,
  onDownload,
  dnd,
}: {
  node: SharedSpaceNodeDTO;
  /** The folder path, when the list mixes folders */
  where: string | null;
  onOpen: (nodeId: string) => void;
  onEdit: (node: SharedSpaceNodeDTO) => void;
  onDownload: (node: SharedSpaceNodeDTO) => void;
  dnd: NodeDnd;
}) {
  const Icon = nodeIcon(node);
  const isFolder = node.type === 'FOLDER';
  const by = node.createdByName ?? '—';
  const when = shortDate(node.updatedAt);
  const size = sizeOf(node);
  return (
    <li
      {...dnd.dragProps(node)}
      {...(isFolder ? dnd.dropProps(node.id) : {})}
      className={cn(
        'group flex items-center rounded-xl bg-white transition hover:shadow-sm hover:ring-1 hover:ring-slate-200',
        dnd.draggingId === node.id && 'opacity-40',
        dnd.isOver(node.id) && 'bg-violet-50 ring-2 ring-violet-400'
      )}
    >
      <button
        type="button"
        onClick={() => onOpen(node.id)}
        className="grid min-w-0 flex-1 grid-cols-[minmax(0,1fr)] items-center gap-3 py-2.5 pl-3 text-left md:grid-cols-[minmax(0,1fr)_9rem_7rem_6.5rem]"
      >
        <span className="flex min-w-0 items-center gap-3">
          <span className={cn('flex h-9 w-9 shrink-0 items-center justify-center rounded-lg', ICON_TILES[node.type])}>
            <Icon className={cn('w-[18px] h-[18px]', NODE_ICON_COLORS[node.type])} />
          </span>
          <span className="min-w-0">
            <span className="block truncate text-sm font-medium text-slate-900">{node.name}</span>
            {/* On a phone the columns fold into this line */}
            <span className="block truncate text-xs text-slate-500 md:hidden">
              {[where, by !== '—' && by, when, size !== '—' && size].filter(Boolean).join(' · ')}
            </span>
            {where && <span className="hidden truncate text-xs text-slate-400 md:block">in {where}</span>}
          </span>
        </span>
        <span className="hidden truncate text-sm text-slate-600 md:block">{by}</span>
        <span
          className="hidden truncate text-sm text-slate-600 md:block"
          title={formatDistanceToNow(new Date(node.updatedAt), { addSuffix: true, locale: it })}
        >
          {when}
        </span>
        <span className="hidden truncate text-sm tabular-nums text-slate-600 md:block">{size}</span>
      </button>
      <button
                    type="button"
                    onClick={() => onDownload(node)}
                    className="shrink-0 rounded-lg p-2 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
                    aria-label={`Scarica ${node.name}`}
                    title="Scarica"
                  >
                    <Download className="w-4 h-4" />
                  </button>
      <button
        type="button"
        onClick={() => onEdit(node)}
        className="mr-1 shrink-0 rounded-lg p-2 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
        aria-label={`Rinomina, sposta o elimina ${node.name}`}
        title="Rinomina, sposta o elimina"
      >
        <MoreHorizontal className="w-4 h-4" />
      </button>
    </li>
  );
}

function EmptyFolder({ isRoot, onCreate }: { isRoot: boolean; onCreate: (type: SharedSpaceNodeType) => void }) {
  return (
    <div className="rounded-2xl border-2 border-dashed border-slate-200 py-10 text-center">
      <FolderOpen className="mx-auto w-8 h-8 text-slate-300" />
      <p className="mt-3 font-medium text-slate-700">{isRoot ? 'Lo spazio è vuoto' : 'Cartella vuota'}</p>
      <p className="mx-auto mt-1 max-w-sm px-4 text-sm text-slate-500">
        Aggiungi una cartella, una nota, una lista di cose da fare o carica dei file (anche trascinandoli qui).
      </p>
      <div className="mt-4 flex flex-wrap justify-center gap-2">
        {NEW_TYPES.map((type) => {
          const Icon = type === 'FILE' ? Upload : NODE_ICONS[type];
          return (
            <button
              key={type}
              type="button"
              onClick={() => onCreate(type)}
              className="btn btn-secondary min-h-9 px-3 text-xs flex items-center gap-1.5"
            >
              <Icon className={cn('w-4 h-4', NODE_ICON_COLORS[type])} /> {NODE_LABELS[type].new}
            </button>
          );
        })}
      </div>
    </div>
  );
}
