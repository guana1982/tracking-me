import { useEffect, useState } from 'react';
import { formatDistanceToNow } from 'date-fns';
import { it } from 'date-fns/locale';
import { Download, ExternalLink, Loader2 } from 'lucide-react';
import type { SharedSpaceNodeDTO } from '@budget/shared';
import { formatSharedSpaceBytes, SHARED_SPACE_PREVIEW_MIME_TYPES } from '@budget/shared';
import { useSharedSpaceFileBlob } from '../../hooks/useSharedSpaceQueries';
import { NODE_ICON_COLORS, nodeIcon } from './SpaceTree';
import { cn } from '../../lib/utils';

const errorMessage = (error: unknown) => (error instanceof Error ? error.message : null);

export const canPreview = (mimeType: string | null) =>
  Boolean(mimeType && (SHARED_SPACE_PREVIEW_MIME_TYPES as readonly string[]).includes(mimeType));

/** Saves a blob under a name, the way a normal download would */
function saveBlob(blob: Blob, fileName: string) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = fileName;
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/**
 * An uploaded file: pictures and PDFs are shown in the page, anything else
 * only gets a download button (never rendered, so an HTML or SVG file cannot
 * run in the app).
 */
export function FileViewer({ spaceId, node }: { spaceId: string; node: SharedSpaceNodeDTO }) {
  const previewable = canPreview(node.fileMimeType);
  const [wantsDownload, setWantsDownload] = useState(false);
  const { data: blob, isFetching, error } = useSharedSpaceFileBlob(spaceId, node.id, previewable || wantsDownload);
  const [url, setUrl] = useState<string | null>(null);

  useEffect(() => {
    if (!blob || !previewable) return;
    // Typed from what the upload declared, so the browser shows it the right way
    const typed = new Blob([blob], { type: node.fileMimeType ?? blob.type });
    const objectUrl = URL.createObjectURL(typed);
    setUrl(objectUrl);
    return () => URL.revokeObjectURL(objectUrl);
  }, [blob, previewable, node.fileMimeType]);

  useEffect(() => {
    if (wantsDownload && blob) {
      saveBlob(blob, node.name);
      setWantsDownload(false);
    }
  }, [wantsDownload, blob, node.name]);

  const Icon = nodeIcon(node);
  const isImage = node.fileMimeType?.startsWith('image/');
  const isPdf = node.fileMimeType === 'application/pdf';

  return (
    <div className="space-y-3">
      <div className="card flex flex-wrap items-center gap-3 p-3">
        <Icon className={cn('w-8 h-8 shrink-0', NODE_ICON_COLORS.FILE)} />
        <div className="min-w-0 flex-1">
          <p className="truncate text-sm font-medium text-slate-900">{node.name}</p>
          <p className="truncate text-xs text-slate-500">
            {node.fileSize !== null && formatSharedSpaceBytes(node.fileSize)} · caricato{' '}
            {formatDistanceToNow(new Date(node.createdAt), { addSuffix: true, locale: it })}
            {node.createdByName && ` da ${node.createdByName}`}
          </p>
        </div>
        <div className="flex gap-2">
          {isPdf && url && (
            <a
              href={url}
              target="_blank"
              rel="noreferrer"
              className="btn btn-secondary min-h-9 px-3 text-xs flex items-center gap-1.5"
            >
              <ExternalLink className="w-3.5 h-3.5" /> Apri
            </a>
          )}
          <button
            type="button"
            onClick={() => (blob ? saveBlob(blob, node.name) : setWantsDownload(true))}
            disabled={wantsDownload && isFetching}
            className="btn btn-primary min-h-9 px-3 text-xs flex items-center gap-1.5"
          >
            {wantsDownload && isFetching ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Download className="w-3.5 h-3.5" />}
            Scarica
          </button>
        </div>
      </div>

      {Boolean(error) && <p className="card text-sm text-red-600">{errorMessage(error)}</p>}

      {previewable && !url && !error && (
        <div className="flex justify-center py-16"><Loader2 className="w-6 h-6 animate-spin text-slate-400" /></div>
      )}
      {url && isImage && (
        <div className="card p-2 flex justify-center bg-slate-100">
          <img src={url} alt={node.name} className="max-h-[70vh] max-w-full rounded-lg object-contain" />
        </div>
      )}
      {url && isPdf && (
        <iframe title={node.name} src={url} className="hidden sm:block h-[75vh] w-full rounded-xl border border-slate-200 bg-white" />
      )}
      {!previewable && (
        <p className="card text-center text-sm text-slate-500 py-8">
          Anteprima non disponibile per questo tipo di file: scaricalo per aprirlo.
        </p>
      )}
    </div>
  );
}
