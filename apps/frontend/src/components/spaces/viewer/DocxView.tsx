import { useEffect, useRef, useState } from 'react';
import { Loader2 } from 'lucide-react';
import { renderAsync } from 'docx-preview';
import { cn } from '../../../lib/utils';

/** Widest page we expect (A4 at 96 dpi plus the wrapper's padding) */
const PAGE_WIDTH = 860;

/** Links that may stay clickable; anything else (javascript:, file:, …) loses its href */
const SAFE_HREF = /^(https?:|mailto:|#)/i;

/**
 * A Word .docx rendered in the page, with its own fonts, tables, pictures and
 * page breaks. On a phone the pages are scaled down to fit, the way a PDF is.
 */
export default function DocxView({ blob }: { blob: Blob }) {
  const body = useRef<HTMLDivElement>(null);
  const styles = useRef<HTMLDivElement>(null);
  const scroller = useRef<HTMLDivElement>(null);
  const [state, setState] = useState<'loading' | 'ready' | 'error'>('loading');
  const [fit, setFit] = useState(1);

  useEffect(() => {
    let cancelled = false;
    const target = body.current;
    const styleTarget = styles.current;
    if (!target || !styleTarget) return;
    setState('loading');
    renderAsync(blob, target, styleTarget, {
      inWrapper: true,
      breakPages: true,
      ignoreLastRenderedPageBreak: true,
      renderHeaders: true,
      renderFooters: true,
      renderFootnotes: true,
      useBase64URL: true,
      experimental: false,
    })
      .then(() => {
        if (cancelled) return;
        target.querySelectorAll('a[href]').forEach((a) => {
          const href = a.getAttribute('href') ?? '';
          if (SAFE_HREF.test(href)) {
            if (!href.startsWith('#')) {
              a.setAttribute('target', '_blank');
              a.setAttribute('rel', 'noopener noreferrer');
            }
          } else {
            a.removeAttribute('href');
          }
        });
        setState('ready');
      })
      .catch(() => !cancelled && setState('error'));
    return () => {
      cancelled = true;
      target.replaceChildren();
      styleTarget.replaceChildren();
    };
  }, [blob]);

  useEffect(() => {
    const el = scroller.current;
    if (!el) return;
    const observer = new ResizeObserver(() => setFit(Math.min(1, (el.clientWidth - 8) / PAGE_WIDTH)));
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  return (
    <div ref={scroller} data-scroll-root className="docx-view h-full overflow-auto overscroll-contain">
      {state === 'loading' && (
        <div className="flex justify-center py-24"><Loader2 className="w-7 h-7 animate-spin text-slate-400" /></div>
      )}
      {state === 'error' && (
        <p className="mx-auto mt-16 max-w-sm rounded-xl bg-white p-6 text-center text-sm text-slate-600">
          Non riesco ad aprire questo documento: prova a scaricarlo.
        </p>
      )}
      <div ref={styles} />
      <div
        ref={body}
        style={{ zoom: fit }}
        className={cn(
          '[&_.docx-wrapper]:!bg-transparent [&_.docx-wrapper]:!px-1 [&_.docx-wrapper]:!py-4 sm:[&_.docx-wrapper]:!p-6 [&_section.docx:not([style*=width])]:w-[794px] [&_section.docx:not([style*=width])]:min-h-[600px] [&_section.docx:not([style*=padding])]:p-[72px]',
          state !== 'ready' && 'hidden',
        )}
      />
    </div>
  );
}
