import type { FastifyPluginAsync } from 'fastify';
import {
  SHARED_SPACE_FILE_MAX_BYTES,
  SHARED_SPACE_PREVIEW_MIME_TYPES,
  uploadSharedSpaceFileSchema,
  createSharedSpaceMemberSchema,
  createSharedSpaceNodeSchema,
  createSharedSpaceSchema,
  createSharedSpaceTodoSchema,
  markSharedSpaceNotificationsSeenSchema,
  renameSharedSpaceSchema,
  saveSharedSpaceNoteSchema,
  sharedSpaceIdSchema,
  updateSharedSpaceNodeSchema,
  updateSharedSpaceTodoSchema,
} from '@budget/shared';
import { sharedSpaceService } from '../services/shared-space.service.js';

type SpaceParams = { Params: { spaceId: string } };
type MemberParams = { Params: { spaceId: string; memberId: string } };
type NodeParams = { Params: { spaceId: string; nodeId: string } };
type TodoParams = { Params: { spaceId: string; nodeId: string; itemId: string } };

const tags = ['Shared spaces'];
const spaceIdOf = (params: { spaceId: string }) => sharedSpaceIdSchema.parse(params.spaceId);
const idOf = (value: string) => sharedSpaceIdSchema.parse(value);

/** base64 is 4 bytes per 3, plus the JSON around it */
const UPLOAD_BODY_LIMIT = Math.ceil((SHARED_SPACE_FILE_MAX_BYTES * 4) / 3) + 64 * 1024;

/**
 * Only types the page previews keep their own Content-Type; anything else
 * (HTML, SVG, scripts…) goes out as an opaque download, never rendered.
 */
export function servedMimeType(mimeType: string): string {
  return (SHARED_SPACE_PREVIEW_MIME_TYPES as readonly string[]).includes(mimeType) ? mimeType : 'application/octet-stream';
}

/** attachment; filename="..." with an ASCII fallback and the real name per RFC 5987 */
export function contentDisposition(fileName: string): string {
  const ascii = fileName.normalize('NFD').replace(/[^\x20-\x7e]/g, '').replace(/["\\]/g, '_') || 'file';
  return `attachment; filename="${ascii}"; filename*=UTF-8''${encodeURIComponent(fileName)}`;
}

export const sharedSpaceRoutes: FastifyPluginAsync = async (fastify) => {
  fastify.get('/notifications', {
    schema: { tags, summary: 'Invitations and items others added, for the in-app bell' },
    handler: async (request) => ({ success: true, data: await sharedSpaceService.listNotifications(request.authUser!) }),
  });

  fastify.post('/notifications/seen', {
    schema: { tags, summary: 'Mark the bell as read, for one space or all of them' },
    handler: async (request) => {
      const { spaceId } = markSharedSpaceNotificationsSeenSchema.parse(request.body ?? {});
      await sharedSpaceService.markNotificationsSeen(request.authUser!, spaceId);
      return { success: true };
    },
  });

  // ---------------------------------------------------------------------------
  // Spaces
  // ---------------------------------------------------------------------------

  fastify.get('/', {
    schema: { tags, summary: 'Spaces the current account belongs to (claims pending invitations)' },
    handler: async (request) => ({ success: true, data: await sharedSpaceService.listSpaces(request.authUser!) }),
  });

  fastify.post('/', {
    schema: { tags, summary: 'Create a space and invite people by Google email' },
    handler: async (request, reply) => {
      const data = createSharedSpaceSchema.parse(request.body);
      reply.status(201);
      return { success: true, data: await sharedSpaceService.createSpace(request.authUser!, data) };
    },
  });

  fastify.get<SpaceParams>('/:spaceId', {
    schema: { tags, summary: 'Space name, members and tree; marks it as read' },
    handler: async (request) => ({
      success: true,
      data: await sharedSpaceService.getSpace(spaceIdOf(request.params), request.authUser!),
    }),
  });

  fastify.put<SpaceParams>('/:spaceId', {
    schema: { tags, summary: 'Rename a space' },
    handler: async (request) => {
      const { name } = renameSharedSpaceSchema.parse(request.body);
      await sharedSpaceService.renameSpace(spaceIdOf(request.params), request.authUser!, name);
      return { success: true };
    },
  });

  fastify.delete<SpaceParams>('/:spaceId', {
    schema: { tags, summary: 'Delete a space with everything in it (owner only)' },
    handler: async (request) => {
      await sharedSpaceService.deleteSpace(spaceIdOf(request.params), request.authUser!);
      return { success: true };
    },
  });

  // ---------------------------------------------------------------------------
  // Members
  // ---------------------------------------------------------------------------

  fastify.post<SpaceParams>('/:spaceId/members', {
    schema: { tags, summary: 'Invite a Google account by email' },
    handler: async (request, reply) => {
      const data = createSharedSpaceMemberSchema.parse(request.body);
      reply.status(201);
      return { success: true, data: await sharedSpaceService.addMember(spaceIdOf(request.params), request.authUser!, data) };
    },
  });

  fastify.post<MemberParams>('/:spaceId/members/:memberId/invite', {
    schema: { tags, summary: 'Send the invitation email again' },
    handler: async (request) => ({
      success: true,
      data: await sharedSpaceService.inviteMember(
        spaceIdOf(request.params),
        idOf(request.params.memberId),
        request.authUser!
      ),
    }),
  });

  fastify.delete<MemberParams>('/:spaceId/members/:memberId', {
    schema: { tags, summary: 'Remove a member (owner) or leave the space' },
    handler: async (request) => {
      await sharedSpaceService.removeMember(spaceIdOf(request.params), idOf(request.params.memberId), request.authUser!);
      return { success: true };
    },
  });

  // ---------------------------------------------------------------------------
  // Tree
  // ---------------------------------------------------------------------------

  fastify.post<SpaceParams>('/:spaceId/nodes', {
    schema: { tags, summary: 'Add a folder, note or todo list' },
    handler: async (request, reply) => {
      const data = createSharedSpaceNodeSchema.parse(request.body);
      reply.status(201);
      return { success: true, data: await sharedSpaceService.createNode(spaceIdOf(request.params), request.authUser!, data) };
    },
  });

  fastify.get<NodeParams>('/:spaceId/nodes/:nodeId', {
    schema: { tags, summary: "A note's text or a list's items" },
    handler: async (request) => ({
      success: true,
      data: await sharedSpaceService.getNode(spaceIdOf(request.params), idOf(request.params.nodeId), request.authUser!),
    }),
  });

  fastify.put<NodeParams>('/:spaceId/nodes/:nodeId', {
    schema: { tags, summary: 'Rename or move a folder, note or list' },
    handler: async (request) => {
      const data = updateSharedSpaceNodeSchema.parse(request.body);
      await sharedSpaceService.updateNode(spaceIdOf(request.params), idOf(request.params.nodeId), request.authUser!, data);
      return { success: true };
    },
  });

  fastify.delete<NodeParams>('/:spaceId/nodes/:nodeId', {
    schema: { tags, summary: 'Delete a folder (with its content), a note or a list' },
    handler: async (request) => {
      await sharedSpaceService.deleteNode(spaceIdOf(request.params), idOf(request.params.nodeId), request.authUser!);
      return { success: true };
    },
  });

  fastify.post<SpaceParams>('/:spaceId/files', {
    bodyLimit: UPLOAD_BODY_LIMIT,
    schema: { tags, summary: 'Upload a file (base64) into a folder, within the per-file and per-space limits' },
    handler: async (request, reply) => {
      const data = uploadSharedSpaceFileSchema.parse(request.body);
      reply.status(201);
      return { success: true, data: await sharedSpaceService.uploadFile(spaceIdOf(request.params), request.authUser!, data) };
    },
  });

  fastify.get<NodeParams>('/:spaceId/nodes/:nodeId/file', {
    schema: { tags, summary: 'The bytes of an uploaded file' },
    handler: async (request, reply) => {
      const file = await sharedSpaceService.getFile(
        spaceIdOf(request.params),
        idOf(request.params.nodeId),
        request.authUser!
      );
      return reply
        .header('Content-Type', servedMimeType(file.mimeType))
        .header('Content-Length', file.data.byteLength)
        .header('Content-Disposition', contentDisposition(file.fileName))
        .header('Cache-Control', 'private, max-age=300')
        .header('X-Content-Type-Options', 'nosniff')
        .header('Content-Security-Policy', "default-src 'none'; sandbox")
        .send(Buffer.from(file.data));
    },
  });

  fastify.put<NodeParams>('/:spaceId/nodes/:nodeId/note', {
    schema: { tags, summary: "Save a note's text; 409 NOTE_CONFLICT if someone saved in between" },
    handler: async (request) => {
      const { content, version } = saveSharedSpaceNoteSchema.parse(request.body);
      return {
        success: true,
        data: await sharedSpaceService.saveNote(
          spaceIdOf(request.params),
          idOf(request.params.nodeId),
          request.authUser!,
          content,
          version
        ),
      };
    },
  });

  // ---------------------------------------------------------------------------
  // Todo items
  // ---------------------------------------------------------------------------

  fastify.post<NodeParams>('/:spaceId/nodes/:nodeId/todos', {
    schema: { tags, summary: 'Add an item at the end of a list' },
    handler: async (request, reply) => {
      const { text } = createSharedSpaceTodoSchema.parse(request.body);
      reply.status(201);
      return {
        success: true,
        data: await sharedSpaceService.addTodo(spaceIdOf(request.params), idOf(request.params.nodeId), request.authUser!, text),
      };
    },
  });

  fastify.post<NodeParams>('/:spaceId/nodes/:nodeId/todos/clear-done', {
    schema: { tags, summary: 'Delete the ticked items of a list' },
    handler: async (request) => ({
      success: true,
      data: await sharedSpaceService.clearDoneTodos(spaceIdOf(request.params), idOf(request.params.nodeId), request.authUser!),
    }),
  });

  fastify.put<TodoParams>('/:spaceId/nodes/:nodeId/todos/:itemId', {
    schema: { tags, summary: 'Tick, untick or edit an item' },
    handler: async (request) => {
      const data = updateSharedSpaceTodoSchema.parse(request.body);
      await sharedSpaceService.updateTodo(
        spaceIdOf(request.params),
        idOf(request.params.nodeId),
        idOf(request.params.itemId),
        request.authUser!,
        data
      );
      return { success: true };
    },
  });

  fastify.delete<TodoParams>('/:spaceId/nodes/:nodeId/todos/:itemId', {
    schema: { tags, summary: 'Delete an item' },
    handler: async (request) => {
      await sharedSpaceService.deleteTodo(
        spaceIdOf(request.params),
        idOf(request.params.nodeId),
        idOf(request.params.itemId),
        request.authUser!
      );
      return { success: true };
    },
  });
};
