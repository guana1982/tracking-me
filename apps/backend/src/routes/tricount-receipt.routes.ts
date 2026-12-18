import type { FastifyPluginAsync } from 'fastify';
import { TRICOUNT_RECEIPT_MAX_BYTES, tricountIdSchema, uploadTricountReceiptSchema } from '@budget/shared';
import { tricountReceiptService } from '../services/tricount-receipt.service.js';

type EntryParams = { Params: { groupId: string; entryId: string } };

const tags = ['Tricount'];

/** base64 is 4 bytes per 3, plus the JSON around it */
const UPLOAD_BODY_LIMIT = Math.ceil((TRICOUNT_RECEIPT_MAX_BYTES * 4) / 3) + 64 * 1024;

/** Receipt photo of a shared expense: /groups/:groupId/entries/:entryId/receipt */
export const tricountReceiptRoutes: FastifyPluginAsync = async (fastify) => {
  const params = (request: { params: { groupId: string; entryId: string } }) => ({
    groupId: tricountIdSchema.parse(request.params.groupId),
    entryId: tricountIdSchema.parse(request.params.entryId),
  });

  fastify.put<EntryParams>('/groups/:groupId/entries/:entryId/receipt', {
    bodyLimit: UPLOAD_BODY_LIMIT,
    schema: { tags, summary: 'Attach or replace the receipt photo of an expense' },
    handler: async (request) => {
      const { groupId, entryId } = params(request);
      const data = uploadTricountReceiptSchema.parse(request.body);
      return {
        success: true,
        data: await tricountReceiptService.upload(groupId, entryId, request.authUser!, data),
      };
    },
  });

  fastify.get<EntryParams>('/groups/:groupId/entries/:entryId/receipt', {
    schema: { tags, summary: 'The receipt photo itself' },
    handler: async (request, reply) => {
      const { groupId, entryId } = params(request);
      const file = await tricountReceiptService.getFile(groupId, entryId, request.authUser!);
      return reply
        .header('Content-Type', file.mimeType)
        .header('Content-Length', file.data.byteLength)
        .header('Cache-Control', 'private, max-age=300')
        .header('X-Content-Type-Options', 'nosniff')
        .send(file.data);
    },
  });

  fastify.delete<EntryParams>('/groups/:groupId/entries/:entryId/receipt', {
    schema: { tags, summary: 'Remove the receipt photo of an expense' },
    handler: async (request) => {
      const { groupId, entryId } = params(request);
      await tricountReceiptService.remove(groupId, entryId, request.authUser!);
      return { success: true };
    },
  });
};
