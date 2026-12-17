import { createPortal } from 'react-dom';
import { lazy, Suspense, useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import { ChevronLeft, ChevronRight, Download, FileQuestion, Loader2, Pencil, X } from 'lucide-react';
import type { SharedSpaceNodeDTO } from '@budget/shared';
import { formatSharedSpaceBytes } from '@budget/shared';
import { useSharedSpaceFileBlob } from '../../../hooks/useSharedSpaceQueries';
import { NODE_ICON_COLORS, nodeIcon } from '../SpaceTree';
import { cn } from '../../../lib/utils';
import { canOpenInApp, fileKind, kindLabel, type FileKind } from './fileKind';
import { saveBlob } from './saveBlob';

// The readers are big, so each one is loaded only when a file of its kind is opened
const PdfView = lazy(() => import('./PdfView'));
const DocxView = lazy(() => import('./DocxView'));
const SheetView = lazy(() => import('./SheetView'));
const TextView = lazy(() => import('./TextView'));

/** How far down a swipe has to go to close the viewer */
const SWIPE_CLOSE = 120;

const errorMessage = (error: unknown) => (error instanceof Error ? error.message : 'Errore nel caricare il file');

const Spinner = () => (
  <div className="flex h-full items-center justify-center"><Loader2 className="w-7 h-7 animate-spin text-slate-400" /></div>
);

interface FileViewerOverlayProps {
  spaceId: string;
  node: SharedSpaceNodeDTO;
  /** The files of the same folder, in the order the list shows them */
  siblings: SharedSpaceNodeDTO[];
  onNavigate: (nodeId: string) => void;
  onClose: () => void;
  onEdit: () => void;
  /** True while a sheet is open on top: keys belong to it */
  paused?: boolean;
}

/**
 * A file opened full screen: PDF, Word, Excel, CSV, text and pictures are
 * shown in the app; anything else gets a card to download it. Arrows (or ← →)
 * go through the other files of the folder; Esc, ✕ or a swipe down close it.
 */
export function FileViewerOverlay({ spaceId, node, siblings, onNavigate, onClose, onEdit, paused = false }: FileViewerOverlayProps) {
  const kind = fileKind(node);
  const inApp = canOpenInApp(kind);
  const [wantsDownload, setWantsDownload] = useState(false);
  const { data: blob, error, isFetching } = useSharedSpaceFileBlob(spaceId, node.id, inApp || wantsDownload);

  const index = siblings.findIndex((n) => n.id === node.id);
  const prev = index > 0 ? siblings[index - 1] : null;
  const next = index >= 0 && index < siblings.length - 1 ? siblings[index + 1] : null;

  useEffect(() => setWantsDownload(false), [node.id]);
  useEffect(() => {
    if (wantsDownload && blob) {
      saveBlob(blob, node.name);
      setWantsDownload(false);
    }
  }, [wantsDownload, blob, node.name]);
  const download = () => (blob ? saveBlob(blob, node.name) : setWantsDownload(true));

  // Keyboard: Esc closes, ← → move through the folder
  useEffect(() => {
    if (paused) return;
    const onKey = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null;
      if (target && /^(INPUT|TEXTAREA|SELECT)$/.test(target.tagName)) return;
      if (event.key === 'Escape') onClose();
      else if (event.key === 'ArrowLeft' && prev) onNavigate(prev.id);
      else if (event.key === 'ArrowRight' && next) onNavigate(next.id);
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [paused, prev, next, onClose, onNavigate]);

  // The page underneath stays still
  useEffect(() => {
    const previous = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = previous;
    };
  }, []);

  const swipe = useSwipe({
    onDown: onClose,
    // Sideways only where the content itself does not scroll sideways
    onLeft: kind === 'image' || !inApp ? () => next && onNavigate(next.id) : undefined,
    onRight: kind === 'image' || !inApp ? () => prev && onNavigate(prev.id) : undefined,
  });

  const Icon = nodeIcon(node);
  const navButton = 'flex h-9 w-9 items-center justify-center rounded-lg text-slate-200 hover:bg-white/10 disabled:opacity-30 disabled:hover:bg-transparent';

  // On <body>, so no stacking context of the page can put the app header above it
  return createPortal(
    <div
      role="dialog"
      aria-modal="true"
      aria-label={node.name}
      className="fixed inset-0 z-[45] flex flex-col bg-slate-900"
      style={{ opacity: swipe.offset ? Math.max(0.4, 1 - swipe.offset / 400) : undefined }}
    >
      <header className="flex shrink-0 items-center gap-1 sm:gap-2 border-b border-white/10 px-2 sm:px-4 py-2 pt-[max(0.5rem,env(safe-area-inset-top))] text-white">
        <button type="button" onClick={onClose} className={navButton} aria-label="Chiudi">
          <X className="w-5 h-5" />
        </button>
        <Icon className={cn('hidden sm:block w-5 h-5 shrink-0', NODE_ICON_COLORS.FILE)} />
        <div className="min-w-0 flex-1 px-1">
          <p className="truncate text-sm font-semibold">{node.name}</p>
          <p className="truncate text-xs text-slate-400">
            {node.fileSize !== null && formatSharedSpaceBytes(node.fileSize)}
            {node.createdByName && ` · da ${node.createdByName}`}
          </p>
        </div>
        {siblings.length > 1 && (
          <div className="flex items-center">
            <button type="button" onClick={() => prev && onNavigate(prev.id)} disabled={!prev} className={navButton} aria-label="File precedente">
              <ChevronLeft className="w-5 h-5" />
            </button>
            <span className="hidden sm:inline min-w-12 text-center text-xs tabular-nums text-slate-400">
              {index + 1} di {siblings.length}
            </span>
            <button type="button" onClick={() => next && onNavigate(next.id)} disabled={!next} className={navButton} aria-label="File successivo">
              <ChevronRight className="w-5 h-5" />
            </button>
          </div>
        )}
        <button type="button" onClick={onEdit} className={navButton} aria-label={`Rinomina, sposta o elimina ${node.name}`}>
          <Pencil className="w-4 h-4" />
        </button>
        <button
          type="button"
          onClick={download}
          disabled={wantsDownload && isFetching}
          className="ml-1 flex h-9 items-center gap-1.5 rounded-lg bg-white px-3 text-sm font-medium text-slate-900 hover:bg-slate-100 disabled:opacity-60"
        >
          {wantsDownload && isFetching ? <Loader2 className="w-4 h-4 animate-spin" /> : <Download className="w-4 h-4" />}
          <span className="hidden sm:inline">Scarica</span>
        </button>
      </header>

      <div
        className="relative min-h-0 flex-1"
        style={{ transform: swipe.offset ? `translateY(${swipe.offset}px)` : undefined, transition: swipe.dragging ? 'none' : 'transform 0.2s' }}
        {...swipe.handlers}
      >
        {!inApp ? (
          <DownloadCard name={node.name} kind={kind} onDownload={download} busy={wantsDownload && isFetching} />
        ) : error ? (
          <Centered>
            <p className="text-sm text-red-300">{errorMessage(error)}</p>
          </Centered>
        ) : !blob ? (
          <Spinner />
        ) : (
          <Suspense fallback={<Spinner />}>
            <FileBody key={node.id} kind={kind} blob={blob} name={node.name} />
          </Suspense>
        )}
      </div>
    </div>,
    document.body,
  );
}

function FileBody({ kind, blob, name }: { kind: FileKind; blob: Blob; name: string }) {
  switch (kind) {
    case 'pdf':
      return <PdfView blob={blob} />;
    case 'docx':
      return <DocxView blob={blob} />;
    case 'xlsx':
      return <SheetView blob={blob} />;
    case 'csv':
      return <SheetView blob={blob} csv />;
    case 'text':
      return <TextView blob={blob} />;
    default:
      return <ImageView blob={blob} name={name} />;
  }
}

function ImageView({ blob, name }: { blob: Blob; name: string }) {
  const [url, setUrl] = useState<string | null>(null);
  useEffect(() => {
    // Served as a download when the type is unusual, so give it back an image type
    const typed = blob.type.startsWith('image/') ? blob : new Blob([blob], { type: 'image/png' });
    const objectUrl = URL.createObjectURL(typed);
    setUrl(objectUrl);
    return () => URL.revokeObjectURL(objectUrl);
  }, [blob]);
  if (!url) return <Spinner />;
  return (
    <div data-scroll-root className="flex h-full items-center justify-center overflow-auto p-2 sm:p-6">
      <img src={url} alt={name} className="max-h-full max-w-full rounded-lg object-contain shadow-2xl" />
    </div>
  );
}

function Centered({ children }: { children: ReactNode }) {
  return <div className="flex h-full items-center justify-center p-6 text-center">{children}</div>;
}

function DownloadCard({ name, kind, onDownload, busy }: { name: string; kind: FileKind; onDownload: () => void; busy: boolean }) {
  return (
    <Centered>
      <div className="w-full max-w-sm rounded-2xl bg-white p-6 shadow-xl">
        <FileQuestion className="mx-auto w-12 h-12 text-slate-400" />
        <p className="mt-3 break-words font-semibold text-slate-900">{name}</p>
        <p className="mt-1 text-sm text-slate-500">
          {kind === 'legacy-office'
            ? `Questo ${kindLabel(name)} non si può aprire qui (i vecchi .doc/.xls, le presentazioni e i file Apple non hanno anteprima). Scaricalo per aprirlo con l'app giusta.`
            : 'Anteprima non disponibile per questo tipo di file: scaricalo per aprirlo.'}
        </p>
        <button type="button" onClick={onDownload} disabled={busy} className="btn btn-primary mt-5 w-full flex items-center justify-center gap-2">
          {busy ? <Loader2 className="w-4 h-4 animate-spin" /> : <Download className="w-4 h-4" />}
          Scarica
        </button>
      </div>
    </Centered>
  );
}

/**
 * Touch swipes on the content: down closes (only when what is under the
 * finger is scrolled to the top), left/right move to the next file.
 */
function useSwipe({ onDown, onLeft, onRight }: { onDown: () => void; onLeft?: () => void; onRight?: () => void }) {
  const start = useRef<{ x: number; y: number; canDown: boolean; axis: 'x' | 'y' | null } | null>(null);
  const [offset, setOffset] = useState(0);
  const [dragging, setDragging] = useState(false);

  const onTouchStart = useCallback((event: React.TouchEvent) => {
    if (event.touches.length !== 1) {
      start.current = null;
      return;
    }
    const touch = event.touches[0];
    const root = (event.target as HTMLElement).closest('[data-scroll-root]');
    start.current = { x: touch.clientX, y: touch.clientY, canDown: !root || root.scrollTop <= 0, axis: null };
  }, []);

  const onTouchMove = useCallback((event: React.TouchEvent) => {
    const s = start.current;
    if (!s || event.touches.length !== 1) {
      start.current = null;
      setOffset(0);
      setDragging(false);
      return;
    }
    const dx = event.touches[0].clientX - s.x;
    const dy = event.touches[0].clientY - s.y;
    if (!s.axis && Math.hypot(dx, dy) > 10) s.axis = Math.abs(dy) > Math.abs(dx) ? 'y' : 'x';
    if (s.axis === 'y' && s.canDown && dy > 0) {
      setDragging(true);
      setOffset(dy);
    }
  }, []);

  const onTouchEnd = useCallback(
    (event: React.TouchEvent) => {
      const s = start.current;
      start.current = null;
      setDragging(false);
      setOffset(0);
      if (!s) return;
      const touch = event.changedTouches[0];
      const dx = touch.clientX - s.x;
      const dy = touch.clientY - s.y;
      if (s.axis === 'y' && s.canDown && dy > SWIPE_CLOSE) onDown();
      else if (s.axis === 'x' && Math.abs(dx) > 60) (dx < 0 ? onLeft : onRight)?.();
    },
    [onDown, onLeft, onRight],
  );

  return { offset, dragging, handlers: { onTouchStart, onTouchMove, onTouchEnd, onTouchCancel: onTouchEnd } };
}
