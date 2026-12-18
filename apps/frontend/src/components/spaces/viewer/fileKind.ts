import type { SharedSpaceNodeDTO } from '@budget/shared';

/** How the viewer shows a file */
export type FileKind = 'image' | 'pdf' | 'docx' | 'xlsx' | 'csv' | 'text' | 'legacy-office' | 'other';

const ext = (name: string) => name.toLowerCase().match(/\.([a-z0-9]+)$/)?.[1] ?? '';

/** By the declared type first, then by the extension (browsers often leave Office types empty) */
export function fileKind(node: Pick<SharedSpaceNodeDTO, 'name' | 'fileMimeType'>): FileKind {
  const mime = (node.fileMimeType ?? '').toLowerCase();
  const e = ext(node.name);
  if (/^image\/(jpeg|png|webp|gif)$/.test(mime) || ['jpg', 'jpeg', 'png', 'webp', 'gif'].includes(e)) return 'image';
  if (mime === 'application/pdf' || e === 'pdf') return 'pdf';
  if (mime.includes('wordprocessingml') || e === 'docx') return 'docx';
  if (mime.includes('spreadsheetml') || ['xlsx', 'xlsm'].includes(e)) return 'xlsx';
  if (mime === 'text/csv' || e === 'csv') return 'csv';
  if (['doc', 'xls', 'ppt', 'pptx', 'odt', 'ods', 'odp', 'rtf', 'pages', 'numbers', 'key'].includes(e)) return 'legacy-office';
  if (mime.startsWith('text/') || ['txt', 'md', 'json', 'log', 'xml', 'yml', 'yaml', 'ini'].includes(e)) return 'text';
  return 'other';
}

/** Kinds the viewer can open in the page */
export const canOpenInApp = (kind: FileKind) => kind !== 'legacy-office' && kind !== 'other';

/** What we call it in Italian, for the download card */
export function kindLabel(name: string): string {
  const e = ext(name);
  if (['doc', 'docx', 'odt', 'rtf', 'pages'].includes(e)) return 'documento';
  if (['xls', 'xlsx', 'ods', 'numbers'].includes(e)) return 'foglio di calcolo';
  if (['ppt', 'pptx', 'odp', 'key'].includes(e)) return 'presentazione';
  return 'file';
}
