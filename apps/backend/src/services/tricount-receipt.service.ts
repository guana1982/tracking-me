import type { TricountReceiptDTO, TricountReceiptMimeType, UploadTricountReceiptDTO } from '@budget/shared';
import { TRICOUNT_RECEIPT_MAX_BYTES } from '@budget/shared';
import { prisma } from '../lib/prisma.js';
import { AppError } from '../lib/error-handler.js';
import type { AuthUser } from '../auth/auth.middleware.js';

const BASE64 = /^[A-Za-z0-9+/]*={0,2}$/;

/**
 * Whether the bytes are the image the upload says they are. The declared type
 * is what the browser is later told to render, so a file that is not that
 * image is refused rather than stored.
 */
export function matchesImageType(data: Uint8Array, mimeType: TricountReceiptMimeType): boolean {
  const starts = (...bytes: number[]) => bytes.every((byte, index) => data[index] === byte);
  switch (mimeType) {
    case 'image/jpeg':
      return starts(0xff, 0xd8, 0xff);
    case 'image/png':
      return starts(0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a);
    case 'image/webp':
      return (
        starts(0x52, 0x49, 0x46, 0x46) &&
        Buffer.from(data.subarray(8, 12)).toString('latin1') === 'WEBP'
      );
    default:
      return false;
  }
}

/** Decoded image bytes, or an error the person can act on */
export function decodeReceipt(input: UploadTricountReceiptDTO): Buffer {
  const content = input.content.replace(/\s+/g, '');
  if (!BASE64.test(content)) {
    throw new AppError('Contenuto della foto non valido', 400, 'INVALID_FILE');
  }
  const data = Buffer.from(content, 'base64');
  if (data.byteLength === 0) {
    throw new AppError('La foto è vuota', 400, 'INVALID_FILE');
  }
  if (data.byteLength > TRICOUNT_RECEIPT_MAX_BYTES) {
    throw new AppError(
      `La foto supera ${Math.round(TRICOUNT_RECEIPT_MAX_BYTES / (1024 * 1024))} MB`,
      400,
      'FILE_TOO_LARGE'
    );
  }
  if (!matchesImageType(data, input.mimeType)) {
    throw new AppError('Il file non è una foto valida', 400, 'INVALID_FILE');
  }
  return data;
}

/**
 * Receipt photos of shared expenses. Like the rest of Tricount, access is by
 * group membership: every member sees, replaces or removes the photo.
 */
class TricountReceiptService {
  /** 404 unless the viewer is in the group and the expense belongs to it */
  private async requireEntry(groupId: string, entryId: string, user: AuthUser): Promise<void> {
    const entry = await prisma.tricountEntry.findFirst({
      where: { id: entryId, groupId, group: { members: { some: { userId: user.id } } } },
      select: { id: true },
    });
    if (!entry) throw new AppError('Spesa non trovata', 404, 'NOT_FOUND');
  }

  async upload(
    groupId: string,
    entryId: string,
    user: AuthUser,
    input: UploadTricountReceiptDTO
  ): Promise<TricountReceiptDTO> {
    await this.requireEntry(groupId, entryId, user);
    const data = decodeReceipt(input);
    const fields = {
      mimeType: input.mimeType,
      sizeBytes: data.byteLength,
      data,
      uploadedByUserId: user.id,
    };
    const saved = await prisma.tricountReceipt.upsert({
      where: { entryId },
      create: { entryId, ...fields },
      update: fields,
      select: { mimeType: true, sizeBytes: true, createdAt: true, updatedAt: true },
    });
    const me = await prisma.tricountMember.findFirst({
      where: { groupId, userId: user.id },
      select: { displayName: true },
    });
    await prisma.tricountGroup.update({ where: { id: groupId }, data: { updatedAt: new Date() } });
    return {
      mimeType: saved.mimeType as TricountReceiptMimeType,
      sizeBytes: saved.sizeBytes,
      uploadedAt: saved.updatedAt.toISOString(),
      uploadedByName: me?.displayName ?? null,
    };
  }

  async getFile(
    groupId: string,
    entryId: string,
    user: AuthUser
  ): Promise<{ mimeType: string; data: Buffer; updatedAt: Date }> {
    await this.requireEntry(groupId, entryId, user);
    const receipt = await prisma.tricountReceipt.findUnique({
      where: { entryId },
      select: { mimeType: true, data: true, updatedAt: true },
    });
    if (!receipt) throw new AppError('Nessuno scontrino allegato', 404, 'NOT_FOUND');
    return { mimeType: receipt.mimeType, data: Buffer.from(receipt.data), updatedAt: receipt.updatedAt };
  }

  async remove(groupId: string, entryId: string, user: AuthUser): Promise<void> {
    await this.requireEntry(groupId, entryId, user);
    await prisma.tricountReceipt.deleteMany({ where: { entryId } });
  }
}

export const tricountReceiptService = new TricountReceiptService();
