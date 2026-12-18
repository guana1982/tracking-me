import { useEffect, useState } from 'react';
import { ArrowUp, ChevronDown, ChevronRight, Folder, FolderOpen, Home, MoreHorizontal, Pencil } from 'lucide-react';
import type { SharedSpaceNodeDTO } from '@budget/shared';
import { sharedSpaceAncestors } from '@budget/shared';
import { childrenOf, NODE_ICON_COLORS, nodeIcon } from './SpaceTree';
import { cn } from '../../lib/utils';

/** Past this many levels the middle ones fold into "…" until tapped */
const MAX_VISIBLE = 4;
/** Indent per level, in px */
const STEP = 18;
/** Sub-folders listed under the open one before "+N altre" */
const MAX_CHILDREN = 6;
const CHILDREN_KEY = 'shared-space:trail-children';

interface Level {
  id: string | null;
  name: string;
  node: SharedSpaceNodeDTO | null;
}

const countLabel = (nodes: SharedSpaceNodeDTO[], folderId: string | null) => {
  const count = nodes.filter((n) => n.parentId === folderId).length;
  return count ? `${count} ${count === 1 ? 'elemento' : 'elementi'}` : 'vuota';
};

/**
 * Where you are, on a phone: the levels from the space down to the open
 * folder (or note, or list), one under the other like a small tree. Every
 * level above is a tap away, and ↑ goes up one. Tapping the open folder
 * shows or hides its sub-folders under it, so you can also go down.
 */
export function PathTrail({
  spaceName,
  nodes,
  current,
  onOpen,
  onEdit,
  className,
}: {
  spaceName: string;
  nodes: SharedSpaceNodeDTO[];
  /** The open folder, note or list; null at the top of the space */
  current: SharedSpaceNodeDTO | null;
  onOpen: (nodeId: string | null) => void;
  onEdit?: () => void;
  className?: string;
}) {
  const [expanded, setExpanded] = useState(false);
  // Remembered, so going down level after level keeps the sub-folders in view
  const [showChildren, setShowChildren] = useState(() => localStorage.getItem(CHILDREN_KEY) !== 'hidden');
  const [allChildren, setAllChildren] = useState(false);
  useEffect(() => setAllChildren(false), [current?.id]);
  const toggleChildren = () => {
    localStorage.setItem(CHILDREN_KEY, showChildren ? 'hidden' : 'shown');
    setShowChildren(!showChildren);
  };
  const levels: Level[] = [
    { id: null, name: spaceName, node: null },
    ...(current ? sharedSpaceAncestors(nodes, current.id).concat(current) : []).map((n) => ({ id: n.id, name: n.name, node: n })),
  ];
  const here = levels[levels.length - 1];
  const parent = levels.length > 1 ? levels[levels.length - 2] : null;

  // Long paths keep the space, the last two levels above here, and "…" for the rest
  const folded = !expanded && levels.length > MAX_VISIBLE + 1;
  const shown: (Level | 'fold')[] = folded ? [levels[0], 'fold', ...levels.slice(-3)] : levels;

  // At the top of the space the title above already says where you are
  if (!current) return null;

  const subfolders = current.type === 'FOLDER' ? childrenOf(nodes, current.id).filter((n) => n.type === 'FOLDER') : [];
  const visibleChildren = allChildren ? subfolders : subfolders.slice(0, MAX_CHILDREN);
  const hereIndent = (shown.length - 1) * STEP;
  const childIndent = hereIndent + STEP;
  const childConnector = (
    <span
      aria-hidden
      className="pointer-events-none absolute w-2.5 rounded-bl-md border-b border-l border-slate-300"
      style={{ left: hereIndent + 19, top: -6, height: 'calc(50% + 6px)' }}
    />
  );

  return (
    <nav aria-label="Dove sei" className={cn('rounded-2xl border border-slate-200 bg-white p-1.5', className)}>
      <ol>
        {shown.map((level, i) => {
          // Position in the trail, so the folded rows stay one step apart
          const depth = i;
          const indent = depth * STEP;
          const isHere = level !== 'fold' && level === here;
          const connector = depth > 0 && (
            // An "L" from the level above into this one
            <span
              aria-hidden
              className="pointer-events-none absolute w-2.5 rounded-bl-md border-b border-l border-slate-300"
              style={{ left: indent - STEP + 15, top: -6, height: 'calc(50% + 6px)' }}
            />
          );

          if (level === 'fold') {
            return (
              <li key="fold" className="relative">
                {connector}
                <button
                  type="button"
                  onClick={() => setExpanded(true)}
                  className="flex h-8 items-center gap-2 rounded-lg px-2 text-slate-400 hover:bg-slate-50"
                  style={{ marginLeft: indent }}
                  aria-label={`Mostra altri ${levels.length - 4} livelli`}
                >
                  <MoreHorizontal className="w-4 h-4" />
                  <span className="text-xs">{levels.length - 4} livelli</span>
                </button>
              </li>
            );
          }

          const Icon = level.node
            ? level.node.type === 'FOLDER'
              ? isHere
                ? FolderOpen
                : Folder
              : nodeIcon(level.node)
            : Home;
          const iconColor = level.node ? NODE_ICON_COLORS[level.node.type] : 'text-slate-500';

          return (
            <li key={level.id ?? 'root'} className={cn('relative', i > 0 && '-mt-0.5')}>
              {connector}
              {isHere ? (
                <div
                  aria-current="location"
                  className="flex min-h-11 items-center gap-2.5 rounded-xl bg-amber-50/70 py-1.5 pl-2.5 pr-1 ring-1 ring-inset ring-amber-200/70"
                  style={{ marginLeft: indent }}
                >
                  {/* With sub-folders: show or hide them; otherwise show this level's contents again */}
                  <button
                    type="button"
                    onClick={() => (subfolders.length ? toggleChildren() : onOpen(level.id))}
                    className="flex min-w-0 flex-1 items-center gap-2.5 self-stretch rounded-lg text-left active:opacity-70"
                    aria-label={
                      subfolders.length
                        ? `${showChildren ? 'Nascondi' : 'Mostra'} le sottocartelle di ${level.name}`
                        : `Apri ${level.name}`
                    }
                    aria-expanded={subfolders.length ? showChildren : undefined}
                  >
                    <Icon className={cn('w-[18px] h-[18px] shrink-0', iconColor)} />
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-sm font-semibold text-slate-900">{level.name}</span>
                      {(!level.node || level.node.type === 'FOLDER') && (
                        <span className="block text-[11px] leading-tight text-slate-500">{countLabel(nodes, level.id)}</span>
                      )}
                    </span>
                    {subfolders.length > 0 &&
                      (showChildren ? (
                        <ChevronDown className="w-4 h-4 shrink-0 text-slate-400" />
                      ) : (
                        <ChevronRight className="w-4 h-4 shrink-0 text-slate-400" />
                      ))}
                  </button>
                  {onEdit && level.node && (
                    <button
                      type="button"
                      onClick={onEdit}
                      className="rounded-lg p-2 text-slate-400 hover:bg-white hover:text-slate-700"
                      aria-label={`Rinomina, sposta o elimina ${level.name}`}
                    >
                      <Pencil className="w-4 h-4" />
                    </button>
                  )}
                  {parent && (
                    <button
                      type="button"
                      onClick={() => onOpen(parent.id)}
                      className="flex items-center gap-1 rounded-lg bg-white px-2.5 py-1.5 text-xs font-medium text-slate-600 shadow-sm ring-1 ring-slate-200 hover:text-slate-900"
                      aria-label={`Torna a ${parent.name}`}
                    >
                      <ArrowUp className="w-3.5 h-3.5" />
                      Su
                    </button>
                  )}
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => onOpen(level.id)}
                  className="flex h-9 max-w-full items-center gap-2 rounded-lg px-2 text-left text-sm text-slate-600 hover:bg-slate-50 active:bg-slate-100"
                  style={{ marginLeft: indent }}
                >
                  <Icon className={cn('w-4 h-4 shrink-0', iconColor)} />
                  <span className="truncate">{level.name}</span>
                </button>
              )}
            </li>
          );
        })}
        {showChildren &&
          visibleChildren.map((folder) => (
            <li key={folder.id} className="relative -mt-0.5">
              {childConnector}
              <button
                type="button"
                onClick={() => onOpen(folder.id)}
                className="flex h-9 w-[calc(100%-var(--indent))] items-center gap-2 rounded-lg px-2 text-left text-sm text-slate-700 hover:bg-slate-50 active:bg-slate-100"
                style={{ marginLeft: childIndent, ['--indent' as string]: `${childIndent}px` }}
              >
                <Folder className="w-4 h-4 shrink-0 text-amber-500" />
                <span className="min-w-0 flex-1 truncate">{folder.name}</span>
                <span className="shrink-0 text-[11px] text-slate-400">{countLabel(nodes, folder.id)}</span>
                <ChevronRight className="w-4 h-4 shrink-0 text-slate-300" />
              </button>
            </li>
          ))}
        {showChildren && !allChildren && subfolders.length > MAX_CHILDREN && (
          <li className="relative -mt-0.5">
            {childConnector}
            <button
              type="button"
              onClick={() => setAllChildren(true)}
              className="flex h-8 items-center gap-2 rounded-lg px-2 text-xs text-slate-400 hover:bg-slate-50"
              style={{ marginLeft: childIndent }}
            >
              <MoreHorizontal className="w-4 h-4" />
              altre {subfolders.length - MAX_CHILDREN}
            </button>
          </li>
        )}
      </ol>
    </nav>
  );
}
