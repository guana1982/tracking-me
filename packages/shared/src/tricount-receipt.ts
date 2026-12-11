import { z } from 'zod';

// ============================================================
// Tricount - receipt photo attached to a shared expense
// ============================================================

/**
 * The browser re-encodes every photo to JPEG before uploading (smaller, and
 * it turns an iPhone HEIC into something every member's browser can show);
 * PNG and WebP are accepted for screenshots of online receipts.
 */
export const TRICOUNT_RECEIPT_MIME_TYPES = ['image/jpeg', 'image/png', 'image/webp'] as const;
export type TricountReceiptMimeType = (typeof TRICOUNT_RECEIPT_MIME_TYPES)[number];

/** A compressed phone photo is 200-500 KB; this only stops an uncompressed upload */
export const TRICOUNT_RECEIPT_MAX_BYTES = 4 * 1024 * 1024;

export interface TricountReceiptDTO {
  mimeType: TricountReceiptMimeType;
  sizeBytes: number;
  uploadedAt: string;
  /** Group name of whoever attached it */
  uploadedByName: string | null;
}

export interface UploadTricountReceiptDTO {
  mimeType: TricountReceiptMimeType;
  /** The image, base64 encoded */
  content: string;
}

export const uploadTricountReceiptSchema = z.object({
  mimeType: z.enum(TRICOUNT_RECEIPT_MIME_TYPES),
  // Cheap upper bound on the encoded text; the decoded size is checked server-side
  content: z
    .string()
    .min(1)
    .max(Math.ceil((TRICOUNT_RECEIPT_MAX_BYTES * 4) / 3) + 4096),
});

// ------------------------------------------------------------
// Reading the total out of OCR text
// ------------------------------------------------------------

export interface ReceiptTotalGuess {
  amount: number;
  /** total: found next to a "Totale"-like word; largest: best guess among all amounts */
  source: 'total' | 'largest';
}

// OCR reads O as 0 and L as I or 1 often enough that an exact "TOTALE" misses
const TOTAL_WORD = /T[O0]T[A4][LI1|]/;
const STRONG_TOTAL = /T[O0]T[A4][LI1|][EF3]?\s*(COMPLESSIV|GENERAL|DA\s*PAGARE|EURO|EUR|€)/;
const PAID_WORDS = /(IMPORTO\s*PAGATO|PAGAMENTO\s*(ELETTRONICO|CARTA|BANCOMAT|POS)|DA\s*PAGARE|AMOUNT\s*DUE)/;
/** Lines that hold an amount that is not what was spent */
const NOT_THE_TOTAL = /(SUB\s*-?\s*T[O0]T|IVA|IMPOST|SCONT|RISPARM|RESTO|CONTANT|CASH|CHANGE|PUNT|BUONO|IMPONIBILE|NETTO|ARTICOL|PEZZI|N\.\s*PZ|VAT|TAX)/;

/** Amounts with two decimals, 1.234,56 / 1,234.56 / 12,34 / 12.34 / 12 ,34 */
const AMOUNT = /(\d{1,3}(?:[.'\s]\d{3})+|\d+)\s?[,.]\s?(\d{2})(?![\d%])/g;

function amountsIn(line: string): number[] {
  const result: number[] = [];
  for (const match of line.matchAll(AMOUNT)) {
    const whole = match[1].replace(/[.'\s]/g, '');
    const value = Number(`${whole}.${match[2]}`);
    if (Number.isFinite(value) && value > 0 && value < 100_000) result.push(value);
  }
  return result;
}

/**
 * The amount paid on a receipt, from the text an OCR engine read off its
 * photo. Italian receipts first ("TOTALE COMPLESSIVO", "IMPORTO PAGATO"),
 * English ones as well. A guess: the person confirms it before it is used.
 */
export function extractReceiptTotal(text: string): ReceiptTotalGuess | null {
  const lines = text
    .split(/\r?\n/)
    .map((line) => line.toUpperCase().replace(/\s+/g, ' ').trim())
    .filter(Boolean);

  // Ranked: the explicit grand total beats a plain "Totale", which beats the
  // payment line (that one can be a partial payment or a gift card)
  const tiers: number[][] = [[], [], []];
  lines.forEach((line, index) => {
    const tier = STRONG_TOTAL.test(line) ? 0 : TOTAL_WORD.test(line) ? 1 : PAID_WORDS.test(line) ? 2 : -1;
    if (tier < 0 || NOT_THE_TOTAL.test(line)) return;
    // The amount usually sits on the same line; some layouts put it below
    const own = amountsIn(line);
    const values = own.length ? own : amountsIn(lines[index + 1] ?? '');
    if (values.length) tiers[tier].push(values[values.length - 1]);
  });
  for (const tier of tiers) {
    if (tier.length) return { amount: Math.max(...tier), source: 'total' };
  }

  // No keyword read: on most receipts the total is the largest figure printed
  // that is not cash handed over or change given back
  const all = lines.filter((line) => !NOT_THE_TOTAL.test(line)).flatMap(amountsIn);
  if (!all.length) return null;
  return { amount: Math.max(...all), source: 'largest' };
}
