import { useCallback, useEffect, useRef, useState } from 'react';
import { formatDistanceToNow } from 'date-fns';
import { it } from 'date-fns/locale';
import { AlertTriangle, Check, Loader2 } from 'lucide-react';
import type { SharedSpaceItemDTO } from '@budget/shared';
import { SHARED_SPACE_NOTE_MAX_LENGTH } from '@budget/shared';
import { ApiError } from '../../lib/api';
import { useQueryClient } from '@tanstack/react-query';
import { sharedSpaceKeys, useSaveSharedSpaceNote } from '../../hooks/useSharedSpaceQueries';

const AUTOSAVE_MS = 1200;

type Status = 'saved' | 'dirty' | 'saving' | 'conflict' | 'error';

/**
 * Free text, saved on its own a moment after you stop typing. Each save quotes the
 * version it started from: if someone else saved in between, nothing is overwritten
 * and you choose whose text to keep.
 */
export function NoteEditor({ spaceId, note }: { spaceId: string; note: SharedSpaceItemDTO }) {
  const save = useSaveSharedSpaceNote(spaceId, note.id);
  const queryClient = useQueryClient();
  const queryClientRef = useRef(queryClient);
  const [text, setText] = useState(note.content ?? '');
  const [status, setStatus] = useState<Status>('saved');
  const [error, setError] = useState<string | null>(null);
  const baseVersion = useRef(note.version);
  const textRef = useRef(text);
  const statusRef = useRef(status);
  const timer = useRef<number>();
  const saveRef = useRef(save);
  saveRef.current = save;
  textRef.current = text;
  statusRef.current = status;

  // Someone else saved and I have nothing pending: show their text
  useEffect(() => {
    if (note.version > baseVersion.current && statusRef.current === 'saved') {
      baseVersion.current = note.version;
      setText(note.content ?? '');
    }
  }, [note.version, note.content]);

  const flush = useCallback(
    (force = false) => {
      window.clearTimeout(timer.current);
      if (!force && statusRef.current !== 'dirty') return;
      const content = textRef.current;
      setStatus('saving');
      saveRef.current.mutate(
        { content, version: baseVersion.current },
        {
          onSuccess: (saved) => {
            baseVersion.current = saved.version;
            // Typed again while saving: keep it dirty so the next round saves it
            setStatus(textRef.current === content ? 'saved' : 'dirty');
            setError(null);
          },
          onError: (err) => {
            if (err instanceof ApiError && err.code === 'NOTE_CONFLICT') {
              setStatus('conflict');
              // Fetch their version now: both choices below need it
              void queryClientRef.current.invalidateQueries({ queryKey: sharedSpaceKeys.node(spaceId, note.id) });
            } else {
              setStatus('error');
              setError(err instanceof Error ? err.message : 'Salvataggio non riuscito');
            }
          },
        }
      );
    },
    [spaceId, note.id]
  );

  // Autosave after a pause, and once more when leaving the note
  useEffect(() => {
    if (status !== 'dirty') return;
    timer.current = window.setTimeout(() => flush(), AUTOSAVE_MS);
    return () => window.clearTimeout(timer.current);
  }, [status, text, flush]);
  useEffect(() => () => flush(), [flush]);

  // Their version has arrived when the cached one is newer than the one I started from
  const hasTheirs = note.version > baseVersion.current;
  const keepTheirs = () => {
    baseVersion.current = note.version;
    setText(note.content ?? '');
    setStatus('saved');
  };
  const keepMine = () => {
    baseVersion.current = note.version;
    flush(true);
  };

  return (
    <div className="space-y-2">
      {status === 'conflict' && (
        <div className="flex flex-col gap-2 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900 sm:flex-row sm:items-center">
          <AlertTriangle className="w-4 h-4 shrink-0" />
          <p className="flex-1">
            {note.updatedByName ?? 'Qualcun altro'} ha modificato la nota mentre scrivevi. Le tue modifiche non sono ancora
            salvate.
          </p>
          <div className="flex gap-2">
            <button type="button" className="btn btn-secondary min-h-8 px-3 text-xs" onClick={keepTheirs} disabled={!hasTheirs}>
              Usa la sua versione
            </button>
            <button type="button" className="btn btn-primary min-h-8 px-3 text-xs" onClick={keepMine} disabled={!hasTheirs}>
              Tieni la mia
            </button>
          </div>
        </div>
      )}
      <textarea
        value={text}
        onChange={(e) => {
          setText(e.target.value);
          if (statusRef.current !== 'conflict') setStatus('dirty');
        }}
        onBlur={() => flush()}
        maxLength={SHARED_SPACE_NOTE_MAX_LENGTH}
        placeholder="Scrivi qui… si salva da solo."
        aria-label={`Testo di ${note.name}`}
        className="block w-full min-h-[55vh] resize-y rounded-xl border border-slate-200 bg-white p-4 text-[15px] leading-relaxed text-slate-800 shadow-sm focus:border-sky-400 focus:outline-none focus:ring-2 focus:ring-sky-100"
      />
      <p className="flex items-center gap-1.5 text-xs text-slate-500" aria-live="polite">
        {status === 'saving' && (
          <>
            <Loader2 className="w-3 h-3 animate-spin" /> Salvataggio…
          </>
        )}
        {status === 'dirty' && 'Modifiche non ancora salvate'}
        {status === 'saved' && (
          <>
            <Check className="w-3 h-3 text-emerald-500" /> Salvata
            {note.updatedByName && (
              <>
                {' '}
                · ultima modifica di {note.updatedByName}{' '}
                {formatDistanceToNow(new Date(note.updatedAt), { addSuffix: true, locale: it })}
              </>
            )}
          </>
        )}
        {status === 'error' && <span className="text-red-600">{error} · riprova a scrivere o esci e rientra</span>}
      </p>
    </div>
  );
}
