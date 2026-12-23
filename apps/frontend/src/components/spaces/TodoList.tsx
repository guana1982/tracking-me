import { useState } from 'react';
import { ChevronDown, ChevronRight, Loader2, Plus, Trash2, X } from 'lucide-react';
import type { SharedSpaceItemDTO, SharedSpaceTodoItemDTO } from '@budget/shared';
import { SHARED_SPACE_TODO_TEXT_MAX_LENGTH } from '@budget/shared';
import { cn } from '../../lib/utils';
import {
  useAddSharedSpaceTodo,
  useClearDoneSharedSpaceTodos,
  useDeleteSharedSpaceTodo,
  useUpdateSharedSpaceTodo,
} from '../../hooks/useSharedSpaceQueries';

const errorMessage = (error: unknown) => (error instanceof Error ? error.message : null);

/** A very plain shared checklist: add, tick, edit, delete; ticked items fold away at the bottom */
export function TodoList({ spaceId, list }: { spaceId: string; list: SharedSpaceItemDTO }) {
  const add = useAddSharedSpaceTodo(spaceId, list.id);
  const update = useUpdateSharedSpaceTodo(spaceId, list.id);
  const remove = useDeleteSharedSpaceTodo(spaceId, list.id);
  const clearDone = useClearDoneSharedSpaceTodos(spaceId, list.id);
  const [draft, setDraft] = useState('');
  const [showDone, setShowDone] = useState(false);

  const open = list.todos.filter((t) => !t.done);
  const done = list.todos.filter((t) => t.done);

  const submit = () => {
    const text = draft.trim();
    if (!text) return;
    setDraft('');
    add.mutate(text, { onError: () => setDraft(text) });
  };

  const rowProps = {
    onToggle: (item: SharedSpaceTodoItemDTO) => update.mutate({ itemId: item.id, data: { done: !item.done } }),
    onRename: (item: SharedSpaceTodoItemDTO, text: string) => update.mutate({ itemId: item.id, data: { text } }),
    onDelete: (item: SharedSpaceTodoItemDTO) => remove.mutate(item.id),
  };

  return (
    <div className="card p-0 overflow-hidden">
      <form
        className="flex items-center gap-2 border-b border-slate-100 px-3 py-2"
        onSubmit={(e) => {
          e.preventDefault();
          submit();
        }}
      >
        <Plus className="w-4 h-4 shrink-0 text-slate-400" />
        <input
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          maxLength={SHARED_SPACE_TODO_TEXT_MAX_LENGTH}
          placeholder="Aggiungi una cosa da fare"
          aria-label="Nuova cosa da fare"
          className="min-w-0 flex-1 bg-transparent py-1.5 text-sm text-slate-800 placeholder:text-slate-400 focus:outline-none"
        />
        <button
          type="submit"
          disabled={!draft.trim() || add.isPending}
          className="btn btn-primary min-h-8 px-3 text-xs disabled:opacity-40"
        >
          {add.isPending ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : 'Aggiungi'}
        </button>
      </form>

      {(add.error || update.error || remove.error || clearDone.error) && (
        <p className="px-4 py-2 text-sm text-red-600">
          {errorMessage(add.error) ?? errorMessage(update.error) ?? errorMessage(remove.error) ?? errorMessage(clearDone.error)}
        </p>
      )}

      {open.length === 0 ? (
        <p className="px-4 py-6 text-center text-sm text-slate-500">
          {done.length ? 'Tutto fatto! 🎉' : 'La lista è vuota: scrivi qui sopra la prima cosa da fare.'}
        </p>
      ) : (
        <ul className="divide-y divide-slate-100">
          {open.map((item) => (
            <TodoRow key={item.id} item={item} {...rowProps} />
          ))}
        </ul>
      )}

      {done.length > 0 && (
        <div className="border-t border-slate-100 bg-slate-50/60">
          <div className="flex items-center justify-between px-3 py-2">
            <button
              type="button"
              onClick={() => setShowDone(!showDone)}
              className="flex items-center gap-1 text-xs font-medium text-slate-600 hover:text-slate-900"
              aria-expanded={showDone}
            >
              {showDone ? <ChevronDown className="w-3.5 h-3.5" /> : <ChevronRight className="w-3.5 h-3.5" />}
              Completate ({done.length})
            </button>
            <button
              type="button"
              onClick={() => {
                if (window.confirm(`Eliminare le ${done.length} voci completate?`)) clearDone.mutate(undefined);
              }}
              disabled={clearDone.isPending}
              className="text-xs font-medium text-slate-500 hover:text-red-600 disabled:opacity-50"
            >
              Svuota completate
            </button>
          </div>
          {showDone && (
            <ul className="divide-y divide-slate-100">
              {done.map((item) => (
                <TodoRow key={item.id} item={item} {...rowProps} />
              ))}
            </ul>
          )}
        </div>
      )}
    </div>
  );
}

function TodoRow({
  item,
  onToggle,
  onRename,
  onDelete,
}: {
  item: SharedSpaceTodoItemDTO;
  onToggle: (item: SharedSpaceTodoItemDTO) => void;
  onRename: (item: SharedSpaceTodoItemDTO, text: string) => void;
  onDelete: (item: SharedSpaceTodoItemDTO) => void;
}) {
  const [editing, setEditing] = useState<string | null>(null);

  const commit = () => {
    const text = editing?.trim();
    setEditing(null);
    if (text && text !== item.text) onRename(item, text);
  };

  return (
    <li className="group flex items-center gap-3 px-3 py-2">
      <input
        type="checkbox"
        checked={item.done}
        onChange={() => onToggle(item)}
        className="h-5 w-5 shrink-0 rounded border-slate-300 text-emerald-600 focus:ring-emerald-500"
        aria-label={item.done ? `Segna "${item.text}" da fare` : `Segna "${item.text}" come fatto`}
      />
      {editing !== null ? (
        <input
          value={editing}
          onChange={(e) => setEditing(e.target.value)}
          onBlur={commit}
          onKeyDown={(e) => {
            if (e.key === 'Enter') commit();
            if (e.key === 'Escape') setEditing(null);
          }}
          maxLength={SHARED_SPACE_TODO_TEXT_MAX_LENGTH}
          autoFocus
          aria-label="Modifica voce"
          className="min-w-0 flex-1 rounded-md border border-sky-300 px-2 py-1 text-sm focus:outline-none focus:ring-2 focus:ring-sky-100"
        />
      ) : (
        <button
          type="button"
          onClick={() => setEditing(item.text)}
          className="min-w-0 flex-1 text-left"
          title="Tocca per modificare"
        >
          <span className={cn('block text-sm break-words', item.done ? 'text-slate-400 line-through' : 'text-slate-800')}>
            {item.text}
          </span>
          {item.done && item.doneByName && <span className="block text-[11px] text-slate-400">fatto da {item.doneByName}</span>}
        </button>
      )}
      <button
        type="button"
        onClick={() => onDelete(item)}
        className="p-1.5 rounded-lg text-slate-300 hover:bg-red-50 hover:text-red-600 sm:opacity-0 sm:group-hover:opacity-100 focus:opacity-100"
        aria-label={`Elimina "${item.text}"`}
      >
        {item.done ? <X className="w-4 h-4" /> : <Trash2 className="w-4 h-4" />}
      </button>
    </li>
  );
}
