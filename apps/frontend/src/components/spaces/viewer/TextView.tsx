import { useEffect, useState } from 'react';
import { Loader2 } from 'lucide-react';

/** Past this only the beginning is shown */
const MAX_CHARS = 1_000_000;

/** Plain text, shown as text (never as HTML) */
export default function TextView({ blob }: { blob: Blob }) {
  const [text, setText] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    blob.text().then((t) => !cancelled && setText(t));
    return () => {
      cancelled = true;
    };
  }, [blob]);

  if (text === null) {
    return <div className="flex justify-center py-24"><Loader2 className="w-7 h-7 animate-spin text-slate-400" /></div>;
  }
  return (
    <div data-scroll-root className="h-full overflow-auto overscroll-contain p-3 sm:p-6">
      <pre className="mx-auto max-w-4xl whitespace-pre-wrap break-words rounded-xl bg-white p-4 sm:p-6 font-mono text-[13px] leading-relaxed text-slate-800 shadow-sm">
        {text.slice(0, MAX_CHARS)}
        {text.length > MAX_CHARS && '\n\n… (file troncato: scaricalo per vederlo tutto)'}
      </pre>
    </div>
  );
}
