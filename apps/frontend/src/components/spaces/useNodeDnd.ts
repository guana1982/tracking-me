import { useCallback, useState, type DragEvent } from 'react';
import type { SharedSpaceNodeDTO } from '@budget/shared';
import { sharedSpaceSubtreeIds } from '@budget/shared';

/** Our own drag type, so files dragged in from the computer are never mistaken for a move */
export const NODE_DRAG_TYPE = 'application/x-condivisi-node';
const ROOT = '__root__';
const keyOf = (folderId: string | null) => folderId ?? ROOT;

export interface NodeDnd {
  draggingId: string | null;
  /** Props for anything that can be picked up: a folder, note, list or file */
  dragProps: (node: SharedSpaceNodeDTO) => {
    draggable: true;
    onDragStart: (e: DragEvent) => void;
    onDragEnd: () => void;
  };
  /** Props for a place to drop into: a folder, or null for the top level */
  dropProps: (folderId: string | null) => {
    onDragOver: (e: DragEvent) => void;
    onDragLeave: (e: DragEvent) => void;
    onDrop: (e: DragEvent) => void;
  };
  /** True while something that can go there is held over it */
  isOver: (folderId: string | null) => boolean;
}

/**
 * Drag and drop to move things between folders (mouse and trackpad; on a phone
 * the same move is in the item's "…" sheet). A folder never goes into itself
 * or into one of its own sub-folders, and dropping where it already is does nothing.
 */
export function useNodeDnd(
  nodes: SharedSpaceNodeDTO[],
  onMove: (node: SharedSpaceNodeDTO, folderId: string | null) => void
): NodeDnd {
  const [draggingId, setDraggingId] = useState<string | null>(null);
  const [overKey, setOverKey] = useState<string | null>(null);

  const canDrop = useCallback(
    (folderId: string | null) => {
      const node = draggingId ? nodes.find((n) => n.id === draggingId) : null;
      if (!node || node.parentId === folderId) return false;
      if (folderId && node.type === 'FOLDER' && sharedSpaceSubtreeIds(nodes, node.id).has(folderId)) return false;
      return true;
    },
    [draggingId, nodes]
  );

  const end = () => {
    setDraggingId(null);
    setOverKey(null);
  };

  return {
    draggingId,
    dragProps: (node) => ({
      draggable: true,
      onDragStart: (e) => {
        e.stopPropagation();
        e.dataTransfer.setData(NODE_DRAG_TYPE, node.id);
        e.dataTransfer.setData('text/plain', node.name);
        e.dataTransfer.effectAllowed = 'move';
        setDraggingId(node.id);
      },
      onDragEnd: end,
    }),
    dropProps: (folderId) => ({
      onDragOver: (e) => {
        if (!e.dataTransfer.types.includes(NODE_DRAG_TYPE) || !canDrop(folderId)) return;
        e.preventDefault();
        e.stopPropagation();
        e.dataTransfer.dropEffect = 'move';
        if (overKey !== keyOf(folderId)) setOverKey(keyOf(folderId));
      },
      onDragLeave: (e) => {
        if (e.currentTarget.contains(e.relatedTarget as Node | null)) return;
        setOverKey((key) => (key === keyOf(folderId) ? null : key));
      },
      onDrop: (e) => {
        if (!e.dataTransfer.types.includes(NODE_DRAG_TYPE)) return;
        e.preventDefault();
        e.stopPropagation();
        const node = nodes.find((n) => n.id === e.dataTransfer.getData(NODE_DRAG_TYPE));
        const allowed = canDrop(folderId);
        end();
        if (node && allowed) onMove(node, folderId);
      },
    }),
    isOver: (folderId) => draggingId !== null && overKey === keyOf(folderId),
  };
}
