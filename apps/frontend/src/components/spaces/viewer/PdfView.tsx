import { useEffect, useRef, useState } from 'react';
import { Loader2, Minus, Plus } from 'lucide-react';
// The legacy build runs on older iPhones and Android browsers too
import * as pdfjs from 'pdfjs-dist/legacy/build/pdf.mjs';
import workerUrl from 'pdfjs-dist/legacy/build/pdf.worker.min.mjs?url';
import type { PDFDocumentProxy } from 'pdfjs-dist/types/src/display/api';

pdfjs.GlobalWorkerOptions.workerSrc = workerUrl;

const ZOOMS = [0.5, 0.75, 1, 1.25, 1.5, 2, 3];
const PAGE_GAP = 16;

/** Pages drawn on canvases as they scroll into view, with zoom; nothing leaves the browser */
export default function PdfView({ blob }: { blob: Blob }) {
  const [doc, setDoc] = useState<PDFDocumentProxy | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pageSize, setPageSize] = useState<{ width: number; height: number } | null>(null);
  const [zoomIndex, setZoomIndex] = useState(2);
  const [fitWidth, setFitWidth] = useState(0);
  const scroller = useRef<HTMLDivElement>(null);

  useEffect(() => {
    let cancelled = false;
    let task: ReturnType<typeof pdfjs.getDocument> | null = null;
    (async () => {
      try {
        const data = new Uint8Array(await blob.arrayBuffer());
        if (cancelled) return;
        task = pdfjs.getDocument({ data });
        const loaded = await task.promise;
        const first = await loaded.getPage(1);
        const viewport = first.getViewport({ scale: 1 });
        if (cancelled) return;
        setPageSize({ width: viewport.width, height: viewport.height });
        setDoc(loaded);
      } catch {
        if (!cancelled) setError('Non riesco ad aprire questo PDF: prova a scaricarlo.');
      }
    })();
    return () => {
      cancelled = true;
      void task?.destroy();
    };
  }, [blob]);

  // 100% = the page as wide as the screen allows (at most 900 px)
  useEffect(() => {
    const el = scroller.current;
    if (!el) return;
    const measure = () => setFitWidth(Math.min(el.clientWidth - 32, 900));
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  const scale = pageSize && fitWidth ? (fitWidth / pageSize.width) * ZOOMS[zoomIndex] : 0;

  return (
    <div className="relative h-full">
      <div ref={scroller} className="h-full overflow-auto bg-slate-700/40 py-4" data-scroll-root>
        {error && <p className="mx-auto max-w-md rounded-xl bg-white p-4 text-center text-sm text-red-600">{error}</p>}
        {!error && (!doc || !scale) && (
          <div className="flex justify-center py-16"><Loader2 className="w-6 h-6 animate-spin text-white/70" /></div>
        )}
        {doc && scale > 0 && (
          <div className="flex flex-col items-center" style={{ gap: PAGE_GAP }}>
            {Array.from({ length: doc.numPages }, (_, i) => (
              <PdfPage key={i} doc={doc} pageNumber={i + 1} scale={scale} estimate={pageSize!} root={scroller.current} />
            ))}
          </div>
        )}
      </div>
      {doc && (
        <div className="absolute bottom-4 left-1/2 flex -translate-x-1/2 items-center gap-1 rounded-full bg-slate-900/90 px-2 py-1 text-white shadow-lg">
          <button
            type="button"
            onClick={() => setZoomIndex(Math.max(0, zoomIndex - 1))}
            disabled={zoomIndex === 0}
            className="p-1.5 rounded-full hover:bg-white/10 disabled:opacity-30"
            aria-label="Riduci"
          >
            <Minus className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={() => setZoomIndex(2)}
            className="min-w-[56px] rounded-full px-2 py-1 text-xs font-medium hover:bg-white/10"
            title="Adatta alla larghezza"
          >
            {Math.round(ZOOMS[zoomIndex] * 100)}%
          </button>
          <button
            type="button"
            onClick={() => setZoomIndex(Math.min(ZOOMS.length - 1, zoomIndex + 1))}
            disabled={zoomIndex === ZOOMS.length - 1}
            className="p-1.5 rounded-full hover:bg-white/10 disabled:opacity-30"
            aria-label="Ingrandisci"
          >
            <Plus className="w-4 h-4" />
          </button>
          <span className="border-l border-white/20 pl-2 pr-1 text-xs text-white/70">
            {doc.numPages} {doc.numPages === 1 ? 'pagina' : 'pagine'}
          </span>
        </div>
      )}
    </div>
  );
}

/** One page: a sized placeholder until it is near the screen, then drawn sharp for the display */
function PdfPage({
  doc,
  pageNumber,
  scale,
  estimate,
  root,
}: {
  doc: PDFDocumentProxy;
  pageNumber: number;
  scale: number;
  estimate: { width: number; height: number };
  root: HTMLElement | null;
}) {
  const holder = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const [visible, setVisible] = useState(false);
  // The page's own size at scale 1, known once it is loaded; the first page's until then
  const [natural, setNatural] = useState(estimate);
  const size = { width: natural.width * scale, height: natural.height * scale };

  useEffect(() => {
    const el = holder.current;
    if (!el) return;
    const observer = new IntersectionObserver(([entry]) => entry.isIntersecting && setVisible(true), {
      root,
      rootMargin: '600px 0px',
    });
    observer.observe(el);
    return () => observer.disconnect();
  }, [root]);

  useEffect(() => {
    if (!visible) return;
    let cancelled = false;
    let task: { cancel: () => void; promise: Promise<unknown> } | null = null;
    (async () => {
      const page = await doc.getPage(pageNumber);
      if (cancelled || !canvas.current) return;
      const viewport = page.getViewport({ scale });
      const base = page.getViewport({ scale: 1 });
      setNatural({ width: base.width, height: base.height });
      const ratio = Math.min(window.devicePixelRatio || 1, 3);
      const c = canvas.current;
      c.width = Math.floor(viewport.width * ratio);
      c.height = Math.floor(viewport.height * ratio);
      task = page.render({
        canvas: c,
        canvasContext: c.getContext('2d')!,
        viewport,
        transform: ratio !== 1 ? [ratio, 0, 0, ratio, 0, 0] : undefined,
      });
      await task.promise.catch(() => undefined);
    })();
    return () => {
      cancelled = true;
      task?.cancel();
    };
  }, [visible, doc, pageNumber, scale]);

  return (
    <div
      ref={holder}
      className="shrink-0 bg-white shadow-lg"
      style={{ width: size.width, height: size.height }}
      aria-label={`Pagina ${pageNumber}`}
    >
      <canvas ref={canvas} style={{ width: size.width, height: size.height, display: 'block' }} />
    </div>
  );
}
