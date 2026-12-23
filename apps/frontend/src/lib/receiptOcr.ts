import { extractReceiptTotal, type ReceiptTotalGuess } from '@budget/shared';

/**
 * Where the OCR engine's files are served from. They ship with the app (see
 * the tesseractAssets plugin in vite.config.ts) rather than from a CDN, and
 * are only downloaded the first time someone reads a receipt (~6 MB, then
 * cached by the browser).
 */
const ASSETS = `${import.meta.env.BASE_URL}tesseract`;

/**
 * Reads the total off a receipt photo, entirely in the browser: the photo is
 * not sent to any OCR service. Returns null when no amount could be read.
 */
export async function readReceiptTotal(image: Blob): Promise<ReceiptTotalGuess | null> {
  const { createWorker, OEM } = await import('tesseract.js');
  const worker = await createWorker('ita', OEM.LSTM_ONLY, {
    workerPath: `${ASSETS}/worker.min.js`,
    corePath: `${ASSETS}/core`,
    langPath: `${ASSETS}/lang`,
  });
  try {
    const { data } = await worker.recognize(image);
    return extractReceiptTotal(data.text);
  } finally {
    await worker.terminate();
  }
}
