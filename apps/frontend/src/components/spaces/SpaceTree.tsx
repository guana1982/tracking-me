import { useEffect, useMemo, useState } from 'react';
import { ChevronDown, ChevronRight, Download, File, FileImage, FileSpreadsheet, FileText, Folder, FolderOpen, ListChecks } from 'lucide-react';
import type { SharedSpaceNodeDTO, SharedSpaceNodeType } from '@budget/shared';
import { sharedSpaceAncestors } from '@budget/shared';
import { cn } from '../../lib/utils';
import type { NodeDnd } from './useNodeDnd';

export const NODE_ICONS: Record<SharedSpaceNodeType, typeof Folder> = {
  FOLDER: Folder,
  NOTE: FileText,
  TODO: ListChecks,
  FILE: File,
};

export const NODE_ICON_COLORS: Record<SharedSpaceNodeType, string> = {
  FOLDER: 'text-amber-500',
  NOTE: 'text-sky-500',
  TODO: 'text-emerald-500',
  FILE: 'text-violet-500',
};

/** A file's icon by its type: picture, PDF/text, spreadsheet, anything else */
export function nodeIcon(node: Pick<SharedSpaceNodeDTO, 'type' | 'fileMimeType' | 'name'>): typeof Folder {
  if (node.type !== 'FILE') return NODE_ICONS[node.type];
  const mime = node.fileMimeType ?? '';
  if (mime.startsWith('image/')) return FileImage;
  if (/sheet|excel|csv/.test(mime) || /\.(xlsx?|csv|ods)$/i.test(node.name)) return FileSpreadsheet;
  if (mime === 'application/pdf' || mime.startsWith('text/') || /word|document/.test(mime) || /\.(pdf|docx?|odt|rtf|txt|md)$/i.test(node.name))
    return FileText;
  return File;
}

/** Folders first, then notes and lists, each by name */
export function sortNodes<T extends SharedSpaceNodeDTO>(nodes: T[]): T[] {
  return [...nodes].sort(
    (a, b) =>
      Number(b.type === 'FOLDER') - Number(a.type === 'FOLDER') || a.name.localeCompare(b.name, 'it', { sensitivity: 'base' })
  );
}

export function childrenOf(nodes: SharedSpaceNodeDTO[], parentId: string | null): SharedSpaceNodeDTO[] {
  return sortNodes(nodes.filter((n) => n.parentId === parentId));
}

/** The whole tree as an outline, for the left column on wider screens */
export function SpaceTree({
  spaceName,
  nodes,
  selectedId,
  onSelect,
  onDownload,
  dnd,
}: {
  spaceName: string;
  nodes: SharedSpaceNodeDTO[];
  selectedId: string | null;
  onSelect: (nodeId: string | null) => void;
  /** null downloads the whole space */
  onDownload: (node: SharedSpaceNodeDTO | null) => void;
  dnd: NodeDnd;
}) {
  const [expanded, setExpanded] = useState<Set<string>>(() => new Set());
  const ancestorKey = useMemo(
    () => sharedSpaceAncestors(nodes, selectedId).map((n) => n.id).join('/'),
    [nodes, selectedId]
  );

  // Opening something deep in the tree unfolds the folders above it
  useEffect(() => {
    if (!ancestorKey && !selectedId) return;
    setExpanded((prev) => {
      const next = new Set(prev);
      for (const id of ancestorKey.split('/').filter(Boolean)) next.add(id);
      if (selectedId && nodes.find((n) => n.id === selectedId)?.type === 'FOLDER') next.add(selectedId);
      return next;
    });
  }, [ancestorKey, selectedId, nodes]);

  // Holding something over a closed folder opens it, to drop deeper
  const hoveredFolder = nodes.find((n) => n.type === 'FOLDER' && dnd.isOver(n.id))?.id ?? null;
  useEffect(() => {
    if (!hoveredFolder) return;
    const timer = window.setTimeout(() => setExpanded((prev) => new Set(prev).add(hoveredFolder)), 700);
    return () => window.clearTimeout(timer);
  }, [hoveredFolder]);

  const toggle = (id: string) =>
    setExpanded((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });

  const renderLevel = (parentId: string | null, depth: number) =>
    childrenOf(nodes, parentId).map((node) => {
      const Icon = node.type === 'FOLDER' && expanded.has(node.id) ? FolderOpen : nodeIcon(node);
      const hasChildren = node.type === 'FOLDER' && nodes.some((n) => n.parentId === node.id);
      return (
        <li key={node.id}>
          <div
            {...dnd.dragProps(node)}
            {...(node.type === 'FOLDER' ? dnd.dropProps(node.id) : {})}
            title="Trascina per spostare"
            className={cn(
              'group flex items-center rounded-lg pr-1 text-sm',
              node.id === selectedId ? 'bg-slate-900 text-white' : 'text-slate-700 hover:bg-slate-100',
              dnd.draggingId === node.id && 'opacity-40',
              dnd.isOver(node.id) && 'bg-violet-100 ring-2 ring-violet-400 text-slate-900'
            )}
            style={{ paddingLeft: 4 + depth * 14 }}
          >
            {node.type === 'FOLDER' ? (
              <button
                type="button"
                onClick={() => toggle(node.id)}
                className={cn('p-1 rounded', !hasChildren && 'invisible')}
                aria-label={expanded.has(node.id) ? `Chiudi ${node.name}` : `Apri ${node.name}`}
              >
                {expanded.has(node.id) ? <ChevronDown className="w-3.5 h-3.5" /> : <ChevronRight className="w-3.5 h-3.5" />}
              </button>
            ) : (
              <span className="w-[22px] shrink-0" />
            )}
            <button
              type="button"
              onClick={() => onSelect(node.id)}
              className="flex min-w-0 flex-1 items-center gap-2 py-1.5 text-left"
            >
              <Icon className={cn('w-4 h-4 shrink-0', node.id === selectedId ? 'text-white' : NODE_ICON_COLORS[node.type])} />
              <span className="truncate">{node.name}</span>
              {node.type === 'TODO' && node.todoOpen > 0 && (
                <span
                  className={cn(
                    'ml-auto shrink-0 rounded-full px-1.5 text-[10px] font-semibold',
                    node.id === selectedId ? 'bg-white/20 text-white' : 'bg-emerald-50 text-emerald-700'
                  )}
                >
                  {node.todoOpen}
                </span>
              )}
            </button>
            <DownloadButton name={node.name} selected={node.id === selectedId} onClick={() => onDownload(node)} />
          </div>
          {node.type === 'FOLDER' && expanded.has(node.id) && hasChildren && <ul>{renderLevel(node.id, depth + 1)}</ul>}
        </li>
      );
    });

  return (
    <nav aria-label="Cartelle" className="text-sm">
      <div className="group relative mb-1">
      <button
        type="button"
        onClick={() => onSelect(null)}
        {...dnd.dropProps(null)}
        className={cn(
          'flex w-full items-center gap-2 rounded-lg py-1.5 pl-2 pr-8 text-left font-semibold',
          selectedId === null ? 'bg-slate-900 text-white' : 'text-slate-900 hover:bg-slate-100',
          dnd.isOver(null) && 'bg-violet-100 ring-2 ring-violet-400 text-slate-900'
        )}
      >
        <FolderOpen className={cn('w-4 h-4', selectedId === null ? 'text-white' : 'text-amber-500')} />
        <span className="truncate">{spaceName}</span>
      </button>
        <span className="absolute right-1 top-1/2 -translate-y-1/2">
          <DownloadButton name={spaceName} selected={selectedId === null} onClick={() => onDownload(null)} />
        </span>
      </div>
      {nodes.length === 0 ? (
        <p className="px-2 py-2 text-xs text-slate-400">Ancora vuoto</p>
      ) : (
        <ul>{renderLevel(null, 0)}</ul>
      )}
    </nav>
  );
}

/** Shown on hover (always on touch screens), so the tree stays quiet */
function DownloadButton({ name, selected, onClick }: { name: string; selected: boolean; onClick: () => void }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={cn(
        'shrink-0 rounded p-1 opacity-0 transition-opacity group-hover:opacity-100 focus-visible:opacity-100 [@media(hover:none)]:opacity-100',
        selected ? 'text-white/70 hover:text-white' : 'text-slate-400 hover:bg-white hover:text-slate-700'
      )}
      aria-label={`Scarica ${name}`}
      title="Scarica"
    >
      <Download className="w-3.5 h-3.5" />
    </button>
  );
}
