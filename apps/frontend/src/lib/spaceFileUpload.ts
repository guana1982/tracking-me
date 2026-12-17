import type { UploadSharedSpaceFileDTO } from '@budget/shared';
import { formatSharedSpaceBytes, SHARED_SPACE_FILE_MAX_BYTES } from '@budget/shared';

/** Camera photos above this get shrunk before upload; smaller images go as they are */
const SHRINK_PHOTOS_ABOVE = 1.5 * 1024 * 1024;
const MAX_SIDE = 2560;
const QUALITY = 0.85;
const SHRINKABLE = ['image/jpeg', 'image/heic', 'image/heif'];

async function toBase64(blob: Blob): Promise<string> {
  const dataUrl = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result as string);
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(blob);
  });
  return dataUrl.slice(dataUrl.indexOf(',') + 1);
}

/** A big phone photo re-encoded as JPEG at most 2560 px wide; null if the browser cannot open it */
async function shrinkPhoto(file: File): Promise<Blob | null> {
  const url = URL.createObjectURL(file);
  try {
    const image = new Image();
    image.src = url;
    await image.decode();
    const scale = Math.min(1, MAX_SIDE / Math.max(image.naturalWidth, image.naturalHeight));
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(image.naturalWidth * scale));
    canvas.height = Math.max(1, Math.round(image.naturalHeight * scale));
    const context = canvas.getContext('2d');
    if (!context) return null;
    context.drawImage(image, 0, 0, canvas.width, canvas.height);
    const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/jpeg', QUALITY));
    return blob && blob.size < file.size ? blob : null;
  } catch {
    return null;
  } finally {
    URL.revokeObjectURL(url);
  }
}

const jpegName = (name: string) => name.replace(/\.(heic|heif|jpe?g)$/i, '') + '.jpg';

/**
 * What goes to the server for one picked file: big camera photos shrunk to a
 * sensible size, everything else untouched. Throws with an Italian message
 * when the file is over the limit even after shrinking.
 */
export async function prepareSpaceFile(file: File, parentId: string | null): Promise<UploadSharedSpaceFileDTO> {
  let blob: Blob = file;
  let fileName = file.name || 'file';
  let mimeType = file.type || 'application/octet-stream';
  if (SHRINKABLE.includes(mimeType.toLowerCase()) && file.size > SHRINK_PHOTOS_ABOVE) {
    const smaller = await shrinkPhoto(file);
    if (smaller) {
      blob = smaller;
      fileName = jpegName(fileName);
      mimeType = 'image/jpeg';
    }
  }
  if (blob.size === 0) throw new Error(`"${file.name}" è vuoto`);
  if (blob.size > SHARED_SPACE_FILE_MAX_BYTES) {
    throw new Error(
      `"${file.name}" pesa ${formatSharedSpaceBytes(blob.size)}: il limite per file è ${formatSharedSpaceBytes(SHARED_SPACE_FILE_MAX_BYTES)}`
    );
  }
  return { fileName, mimeType, content: await toBase64(blob), parentId };
}
