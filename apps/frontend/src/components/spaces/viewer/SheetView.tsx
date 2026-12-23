import { useEffect, useMemo, useState } from 'react';
import { Loader2 } from 'lucide-react';
import { cn } from '../../../lib/utils';

type Cell = string | number | boolean | Date | null;
interface SheetTab {
  name: string;
  rows: Cell[][];
}

/** Big sheets are cut here, so the page stays quick on a phone */
const MAX_ROWS = 1000;
const MAX_COLS = 100;

/** A, B, …, Z, AA, AB, … */
function columnName(index: number): string {
  let name = '';
  for (let n = index + 1; n > 0; n = Math.floor((n - 1) / 26)) name = String.fromCharCode(65 + ((n - 1) % 26)) + name;
  return name;
}

const numberFormat = new Intl.NumberFormat('it-IT', { maximumFractionDigits: 10 });

function formatCell(value: Cell): string {
  if (value === null || value === undefined) return '';
  if (value instanceof Date) {
    const hasTime = value.getUTCHours() || value.getUTCMinutes() || value.getUTCSeconds();
    return value.toLocaleString('it-IT', {
      timeZone: 'UTC',
      day: '2-digit',
      month: '2-digit',
      year: 'numeric',
      ...(hasTime ? { hour: '2-digit', minute: '2-digit' } : {}),
    });
  }
  if (typeof value === 'number') return numberFormat.format(value);
  if (typeof value === 'boolean') return value ? 'VERO' : 'FALSO';
  return value;
}

/** A small CSV reader: quotes, doubled quotes, and `;` (Italian Excel) or `,` as separator */
export function parseCsv(text: string): string[][] {
  const firstLine = text.slice(0, text.search(/\r?\n|$/));
  const separator = (firstLine.match(/;/g)?.length ?? 0) > (firstLine.match(/,/g)?.length ?? 0) ? ';' : firstLine.includes('\t') && !firstLine.includes(',') ? '\t' : ',';
  const rows: string[][] = [];
  let row: string[] = [];
  let field = '';
  let quoted = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (quoted) {
      if (c === '"' && text[i + 1] === '"') {
        field += '"';
        i++;
      } else if (c === '"') quoted = false;
      else field += c;
    } else if (c === '"' && field === '') quoted = true;
    else if (c === separator) {
      row.push(field);
      field = '';
    } else if (c === '\n' || c === '\r') {
      if (c === '\r' && text[i + 1] === '\n') i++;
      row.push(field);
      rows.push(row);
      row = [];
      field = '';
    } else field += c;
  }
  if (field !== '' || row.length) {
    row.push(field);
    rows.push(row);
  }
  return rows;
}

/** Excel .xlsx (one tab per sheet) or CSV, read-only, in a grid like the spreadsheet's */
export default function SheetView({ blob, csv = false }: { blob: Blob; csv?: boolean }) {
  const [sheets, setSheets] = useState<SheetTab[] | null>(null);
  const [error, setError] = useState(false);
  const [active, setActive] = useState(0);

  useEffect(() => {
    let cancelled = false;
    setSheets(null);
    setError(false);
    setActive(0);
    (async () => {
      try {
        let tabs: SheetTab[];
        if (csv) {
          tabs = [{ name: 'CSV', rows: parseCsv((await blob.text()).replace(/^\uFEFF/, '')) }];
        } else {
          const { default: readXlsxFile } = await import('read-excel-file/browser');
          const result = await readXlsxFile(blob);
          tabs = result.map((s) => ({ name: s.sheet, rows: s.data as Cell[][] }));
        }
        if (!cancelled) setSheets(tabs);
      } catch {
        if (!cancelled) setError(true);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [blob, csv]);

  const sheet = sheets?.[active];
  const grid = useMemo(() => {
    if (!sheet) return null;
    const rows = sheet.rows.slice(0, MAX_ROWS);
    const width = Math.min(MAX_COLS, Math.max(1, ...rows.map((r) => r.length)));
    const cutRows = sheet.rows.length > MAX_ROWS;
    const cutCols = sheet.rows.some((r) => r.length > MAX_COLS);
    return { rows, width, cut: cutRows || cutCols };
  }, [sheet]);

  if (error) {
    return (
      <p className="mx-auto mt-16 max-w-sm rounded-xl bg-white p-6 text-center text-sm text-slate-600">
        Non riesco ad aprire questo foglio: prova a scaricarlo.
      </p>
    );
  }
  if (!sheets || !grid) {
    return <div className="flex justify-center py-24"><Loader2 className="w-7 h-7 animate-spin text-slate-400" /></div>;
  }

  return (
    <div className="flex h-full flex-col bg-white">
      <div data-scroll-root className="min-h-0 flex-1 overflow-auto overscroll-contain">
        {grid.rows.length === 0 ? (
          <p className="py-16 text-center text-sm text-slate-500">Questo foglio è vuoto.</p>
        ) : (
          <table className="border-separate border-spacing-0 text-[13px] text-slate-800">
            <thead>
              <tr>
                <th className="sticky left-0 top-0 z-20 min-w-10 border-b border-r border-slate-300 bg-slate-100" />
                {Array.from({ length: grid.width }, (_, c) => (
                  <th
                    key={c}
                    className="sticky top-0 z-10 min-w-20 border-b border-r border-slate-300 bg-slate-100 px-2 py-1 text-xs font-medium text-slate-500"
                  >
                    {columnName(c)}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {grid.rows.map((row, r) => (
                <tr key={r}>
                  <th className="sticky left-0 z-10 border-b border-r border-slate-300 bg-slate-100 px-2 py-1 text-right text-xs font-medium text-slate-500">
                    {r + 1}
                  </th>
                  {Array.from({ length: grid.width }, (_, c) => {
                    const value = row[c] ?? null;
                    return (
                      <td
                        key={c}
                        title={typeof value === 'string' && value.length > 40 ? value : undefined}
                        className={cn(
                          'max-w-[18rem] truncate border-b border-r border-slate-200 px-2 py-1',
                          (typeof value === 'number' || value instanceof Date) && 'text-right tabular-nums',
                        )}
                      >
                        {formatCell(value)}
                      </td>
                    );
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        )}
        {grid.cut && (
          <p className="sticky left-0 px-3 py-3 text-xs text-slate-500">
            Mostro le prime {MAX_ROWS} righe e {MAX_COLS} colonne: scarica il file per vederlo tutto.
          </p>
        )}
      </div>
      {sheets.length > 1 && (
        <div className="flex shrink-0 gap-1 overflow-x-auto border-t border-slate-200 bg-slate-50 px-2 py-1.5 pb-[max(0.375rem,env(safe-area-inset-bottom))]">
          {sheets.map((s, i) => (
            <button
              key={i}
              type="button"
              onClick={() => setActive(i)}
              className={cn(
                'shrink-0 rounded-md px-3 py-1.5 text-xs font-medium',
                i === active ? 'bg-white text-emerald-700 shadow-sm ring-1 ring-slate-200' : 'text-slate-600 hover:bg-slate-200',
              )}
            >
              {s.name}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
