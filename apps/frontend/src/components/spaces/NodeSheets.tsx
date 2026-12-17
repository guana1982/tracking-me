import { useEffect, useMemo, useState } from 'react';
import { Loader2, Trash2 } from 'lucide-react';
import type { SharedSpaceNodeDTO, SharedSpaceNodeType } from '@budget/shared';
import {
  SHARED_SPACE_MAX_DEPTH,
  sharedSpaceAncestors,
  sharedSpaceDepth,
  sharedSpaceSubtreeHeight,
  sharedSpaceSubtreeIds,
} from '@budget/shared';
import { Sheet } from '../kitchen/Sheet';
import { NODE_ICON_COLORS, NODE_ICONS, nodeIcon } from './SpaceTree';
import { cn } from '../../lib/utils';

export const NODE_LABELS: Record<SharedSpaceNodeType, { one: string; new: string; placeholder: string }> = {
  FOLDER: { one: 'cartella', new: 'Nuova cartella', placeholder: 'Es. Bollette' },
  NOTE: { one: 'nota', new: 'Nuova nota', placeholder: 'Es. Idee regali' },
  TODO: { one: 'lista', new: 'Nuova lista', placeholder: 'Es. Cose da fare in casa' },
  FILE: { one: 'file', new: 'Carica file', placeholder: 'Es. Bolletta gennaio.pdf' },
};

const errorMessage = (error: unknown) => (error instanceof Error ? error.message : null);

/** "Casa / Bollette" for a folder id, the space name for the top level */
function folderPath(nodes: SharedSpaceNodeDTO[], folderId: string | null, spaceName: string): string {
  if (!folderId) return spaceName;
  const folder = nodes.find((n) => n.id === folderId);
  return [...sharedSpaceAncestors(nodes, folderId), ...(folder ? [folder] : [])].map((n) => n.name).join(' / ');
}

/** Name a new folder, note or list */
export function CreateNodeSheet({
  type,
  parentId,
  nodes,
  spaceName,
  isSaving,
  error,
  onClose,
  onCreate,
}: {
  type: SharedSpaceNodeType | null;
  parentId: string | null;
  nodes: SharedSpaceNodeDTO[];
  spaceName: string;
  isSaving: boolean;
  error: unknown;
  onClose: () => void;
  onCreate: (name: string) => void;
}) {
  const [name, setName] = useState('');
  useEffect(() => setName(''), [type]);
  if (!type) return null;
  const Icon = NODE_ICONS[type];
  return (
    <Sheet
      isOpen
      onClose={onClose}
      title={NODE_LABELS[type].new}
      subtitle={`In ${folderPath(nodes, parentId, spaceName)}`}
      icon={<Icon className={cn('w-5 h-5', NODE_ICON_COLORS[type])} />}
    >
      <form
        className="space-y-3"
        onSubmit={(e) => {
          e.preventDefault();
          if (name.trim()) onCreate(name.trim());
        }}
      >
        <div>
          <label className="label" htmlFor="node-name">Nome</label>
          <input
            id="node-name"
            className="input"
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder={NODE_LABELS[type].placeholder}
            maxLength={120}
            autoFocus
          />
        </div>
        {Boolean(error) && <p className="text-sm text-red-600">{errorMessage(error)}</p>}
        <button type="submit" className="btn btn-primary w-full" disabled={!name.trim() || isSaving}>
          {isSaving && <Loader2 className="w-4 h-4 mr-2 animate-spin" />}
          Crea {NODE_LABELS[type].one}
        </button>
      </form>
    </Sheet>
  );
}

/** Rename, move to another folder, or delete */
export function EditNodeSheet({
  node,
  nodes,
  spaceName,
  isSaving,
  isDeleting,
  error,
  onClose,
  onSave,
  onDelete,
}: {
  node: SharedSpaceNodeDTO | null;
  nodes: SharedSpaceNodeDTO[];
  spaceName: string;
  isSaving: boolean;
  isDeleting: boolean;
  error: unknown;
  onClose: () => void;
  onSave: (data: { name?: string; parentId?: string | null }) => void;
  onDelete: () => void;
}) {
  const [name, setName] = useState('');
  const [parentId, setParentId] = useState<string>('');
  useEffect(() => {
    setName(node?.name ?? '');
    setParentId(node?.parentId ?? '');
  }, [node]);

  // Folders it can move into: not itself, not inside itself, not past the depth limit
  const targets = useMemo(() => {
    if (!node) return [];
    const blocked = node.type === 'FOLDER' ? sharedSpaceSubtreeIds(nodes, node.id) : new Set<string>();
    const height = node.type === 'FOLDER' ? sharedSpaceSubtreeHeight(nodes, node.id) : 0;
    return nodes
      .filter((n) => n.type === 'FOLDER' && !blocked.has(n.id))
      .filter((n) => node.type !== 'FOLDER' || sharedSpaceDepth(nodes, n.id) + 1 + height <= SHARED_SPACE_MAX_DEPTH)
      .map((n) => ({ id: n.id, label: folderPath(nodes, n.id, spaceName) }))
      .sort((a, b) => a.label.localeCompare(b.label, 'it'));
  }, [node, nodes, spaceName]);

  if (!node) return null;
  const Icon = nodeIcon(node);
  const inside = node.type === 'FOLDER' ? sharedSpaceSubtreeIds(nodes, node.id).size - 1 : 0;
  const changed = name.trim() !== node.name || parentId !== (node.parentId ?? '');

  return (
    <Sheet
      isOpen
      onClose={onClose}
      title={`Modifica ${NODE_LABELS[node.type].one}`}
      subtitle={node.name}
      icon={<Icon className={cn('w-5 h-5', NODE_ICON_COLORS[node.type])} />}
    >
      <form
        className="space-y-3"
        onSubmit={(e) => {
          e.preventDefault();
          if (!changed || !name.trim()) return;
          onSave({
            ...(name.trim() !== node.name ? { name: name.trim() } : {}),
            ...(parentId !== (node.parentId ?? '') ? { parentId: parentId || null } : {}),
          });
        }}
      >
        <div>
          <label className="label" htmlFor="edit-node-name">Nome</label>
          <input id="edit-node-name" className="input" value={name} onChange={(e) => setName(e.target.value)} maxLength={120} />
        </div>
        <div>
          <label className="label" htmlFor="edit-node-parent">Posizione (scegli una cartella per spostarlo)</label>
          <select id="edit-node-parent" className="input" value={parentId} onChange={(e) => setParentId(e.target.value)}>
            <option value="">{spaceName} (primo livello)</option>
            {targets.map((t) => (
              <option key={t.id} value={t.id}>
                {t.label}
              </option>
            ))}
          </select>
        </div>
        {Boolean(error) && <p className="text-sm text-red-600">{errorMessage(error)}</p>}
        <button type="submit" className="btn btn-primary w-full" disabled={!changed || !name.trim() || isSaving}>
          {isSaving && <Loader2 className="w-4 h-4 mr-2 animate-spin" />}
          Salva
        </button>
        <div className="border-t border-slate-100 pt-3">
          <button
            type="button"
            disabled={isDeleting}
            onClick={() => {
              const what =
                node.type === 'FOLDER' && inside > 0
                  ? `la cartella "${node.name}" e i ${inside} elementi al suo interno`
                  : `"${node.name}"`;
              if (window.confirm(`Eliminare ${what} per tutti? Non si può annullare.`)) onDelete();
            }}
            className="flex items-center gap-1.5 text-sm font-medium text-red-600 hover:text-red-700 disabled:opacity-50"
          >
            {isDeleting ? <Loader2 className="w-4 h-4 animate-spin" /> : <Trash2 className="w-4 h-4" />}
            Elimina {NODE_LABELS[node.type].one}
          </button>
        </div>
      </form>
    </Sheet>
  );
}
