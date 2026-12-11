import type { UploadTricountReceiptDTO } from '@budget/shared';

/** Long side of the stored photo: plenty to read a receipt, a few hundred KB as JPEG */
const MAX_SIDE = 1600;
const QUALITY = 0.82;

async function loadImage(file: Blob): Promise<HTMLImageElement> {
  const url = URL.createObjectURL(file);
  try {
    const image = new Image();
    image.src = url;
    await image.decode();
    return image;
  } finally {
    // decode() has the pixels by now; the element keeps working without the URL
    setTimeout(() => URL.revokeObjectURL(url), 0);
  }
}

/**
 * The photo as it is uploaded: shrunk, re-encoded as JPEG and turned the
 * right way up (the browser applies the EXIF orientation when it draws).
 * Re-encoding also turns an iPhone HEIC into something every browser shows.
 */
export async function prepareReceiptPhoto(file: File): Promise<{ blob: Blob; upload: UploadTricountReceiptDTO }> {
  let image: HTMLImageElement;
  try {
    image = await loadImage(file);
  } catch {
    throw new Error('Questo formato di foto non si può aprire nel browser. Prova con una JPEG o PNG.');
  }
  const scale = Math.min(1, MAX_SIDE / Math.max(image.naturalWidth, image.naturalHeight));
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(image.naturalWidth * scale));
  canvas.height = Math.max(1, Math.round(image.naturalHeight * scale));
  const context = canvas.getContext('2d');
  if (!context) throw new Error('Impossibile elaborare la foto');
  // JPEG has no transparency: a PNG screenshot would otherwise turn black
  context.fillStyle = '#ffffff';
  context.fillRect(0, 0, canvas.width, canvas.height);
  context.drawImage(image, 0, 0, canvas.width, canvas.height);

  const blob = await new Promise<Blob>((resolve, reject) =>
    canvas.toBlob((result) => (result ? resolve(result) : reject(new Error('Impossibile comprimere la foto'))), 'image/jpeg', QUALITY)
  );
  return { blob, upload: { mimeType: 'image/jpeg', content: await toBase64(blob) } };
}

async function toBase64(blob: Blob): Promise<string> {
  const dataUrl = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result as string);
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(blob);
  });
  return dataUrl.slice(dataUrl.indexOf(',') + 1);
}
