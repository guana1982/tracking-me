import type { FastifyPluginAsync } from 'fastify';
import {
  createTricountGroupSchema,
  createTricountMemberSchema,
  markTricountNotificationsSeenSchema,
  tricountEntryInputSchema,
  tricountIdSchema,
  updateTricountGroupSchema,
  updateTricountGroupNoteSchema,
  updateTricountMemberSchema,
} from '@budget/shared';
import { tricountService } from '../services/tricount.service.js';

type GroupParams = { Params: { groupId: string } };
type MemberParams = { Params: { groupId: string; memberId: string } };
type EntryParams = { Params: { groupId: string; entryId: string } };

const tags = ['Tricount'];

export const tricountRoutes: FastifyPluginAsync = async (fastify) => {
  fastify.get('/notifications', {
    schema: { tags, summary: 'Expenses and reimbursements others added, for the in-app bell' },
    handler: async (request) => ({ success: true, data: await tricountService.listNotifications(request.authUser!) }),
  });

  fastify.post('/notifications/seen', {
    schema: { tags, summary: 'Mark the bell as read, for one group or all of them' },
    handler: async (request) => {
      const { groupId } = markTricountNotificationsSeenSchema.parse(request.body ?? {});
      await tricountService.markNotificationsSeen(request.authUser!, groupId);
      return { success: true };
    },
  });

  fastify.get('/groups', {
    schema: { tags, summary: 'Groups the current account belongs to (claims pending invitations)' },
    handler: async (request) => ({ success: true, data: await tricountService.listGroups(request.authUser!) }),
  });

  fastify.post('/groups', {
    schema: { tags, summary: 'Create a group with the current account as owner' },
    handler: async (request, reply) => {
      const data = createTricountGroupSchema.parse(request.body);
      reply.status(201);
      return { success: true, data: await tricountService.createGroup(request.authUser!, data) };
    },
  });

  fastify.get<GroupParams>('/groups/:groupId', {
    schema: { tags, summary: 'Members, expenses, balances and suggested settlements' },
    handler: async (request) => {
      const groupId = tricountIdSchema.parse(request.params.groupId);
      return { success: true, data: await tricountService.getGroup(groupId, request.authUser!) };
    },
  });

  fastify.put<GroupParams>('/groups/:groupId', {
    schema: { tags, summary: 'Rename a group' },
    handler: async (request) => {
      const groupId = tricountIdSchema.parse(request.params.groupId);
      const { name } = updateTricountGroupSchema.parse(request.body);
      await tricountService.renameGroup(groupId, request.authUser!, name);
      return { success: true };
    },
  });

  fastify.put<GroupParams>('/groups/:groupId/note', {
    schema: { tags, summary: 'Set or clear the free-text note of a group (any member)' },
    handler: async (request) => {
      const groupId = tricountIdSchema.parse(request.params.groupId);
      const { note } = updateTricountGroupNoteSchema.parse(request.body);
      await tricountService.updateGroupNote(groupId, request.authUser!, note);
      return { success: true };
    },
  });

  fastify.delete<GroupParams>('/groups/:groupId', {
    schema: { tags, summary: 'Delete a group (owner only)' },
    handler: async (request) => {
      const groupId = tricountIdSchema.parse(request.params.groupId);
      await tricountService.deleteGroup(groupId, request.authUser!);
      return { success: true };
    },
  });

  fastify.post<GroupParams>('/groups/:groupId/members', {
    schema: { tags, summary: 'Add a participant, optionally inviting a Google account by email' },
    handler: async (request, reply) => {
      const groupId = tricountIdSchema.parse(request.params.groupId);
      const data = createTricountMemberSchema.parse(request.body);
      reply.status(201);
      return { success: true, data: await tricountService.addMember(groupId, request.authUser!, data) };
    },
  });

  fastify.put<MemberParams>('/groups/:groupId/members/:memberId', {
    schema: { tags, summary: 'Rename, re-invite or toggle Dashboard sync for a participant' },
    handler: async (request) => {
      const groupId = tricountIdSchema.parse(request.params.groupId);
      const memberId = tricountIdSchema.parse(request.params.memberId);
      const data = updateTricountMemberSchema.parse(request.body);
      return { success: true, data: await tricountService.updateMember(groupId, memberId, request.authUser!, data) };
    },
  });

  fastify.post<MemberParams>('/groups/:groupId/members/:memberId/invite', {
    schema: { tags, summary: 'Send the invitation email again' },
    handler: async (request) => {
      const groupId = tricountIdSchema.parse(request.params.groupId);
      const memberId = tricountIdSchema.parse(request.params.memberId);
      return { success: true, data: await tricountService.inviteMember(groupId, memberId, request.authUser!) };
    },
  });

  fastify.delete<MemberParams>('/groups/:groupId/members/:memberId', {
    schema: { tags, summary: 'Remove a participant with no expenses' },
    handler: async (request) => {
      const groupId = tricountIdSchema.parse(request.params.groupId);
      const memberId = tricountIdSchema.parse(request.params.memberId);
      await tricountService.removeMember(groupId, memberId, request.authUser!);
      return { success: true };
    },
  });

  fastify.post<GroupParams>('/groups/:groupId/entries', {
    schema: { tags, summary: 'Add an expense or a reimbursement' },
    handler: async (request, reply) => {
      const groupId = tricountIdSchema.parse(request.params.groupId);
      const data = tricountEntryInputSchema.parse(request.body);
      reply.status(201);
      return { success: true, data: await tricountService.createEntry(groupId, request.authUser!, data) };
    },
  });

  fastify.put<EntryParams>('/groups/:groupId/entries/:entryId', {
    schema: { tags, summary: 'Edit an expense or a reimbursement' },
    handler: async (request) => {
      const groupId = tricountIdSchema.parse(request.params.groupId);
      const entryId = tricountIdSchema.parse(request.params.entryId);
      const data = tricountEntryInputSchema.parse(request.body);
      await tricountService.updateEntry(groupId, entryId, request.authUser!, data);
      return { success: true };
    },
  });

  fastify.delete<EntryParams>('/groups/:groupId/entries/:entryId', {
    schema: { tags, summary: 'Delete an expense or a reimbursement' },
    handler: async (request) => {
      const groupId = tricountIdSchema.parse(request.params.groupId);
      const entryId = tricountIdSchema.parse(request.params.entryId);
      await tricountService.deleteEntry(groupId, entryId, request.authUser!);
      return { success: true };
    },
  });
};
