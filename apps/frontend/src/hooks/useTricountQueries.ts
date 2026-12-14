import { useEffect } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type {
  CreateTricountGroupDTO,
  CreateTricountMemberDTO,
  TricountEntryInputDTO,
  UpdateTricountMemberDTO,
} from '@budget/shared';
import { tricountApi } from '../lib/tricountApi';
import type { ReceiptChange } from '../components/tricount/ReceiptField';

const tricountKeys = {
  all: ['tricount'] as const,
  groups: ['tricount', 'groups'] as const,
  group: (groupId: string) => ['tricount', 'group', groupId] as const,
  notifications: ['tricount', 'notifications'] as const,
};

export function useTricountGroups() {
  return useQuery({ queryKey: tricountKeys.groups, queryFn: tricountApi.listGroups });
}

/**
 * Polls while open so the other person's new expenses show up without a reload.
 * Each load also marks the group as read on the server, so the bell is refreshed after it.
 */
export function useTricountGroup(groupId: string | undefined) {
  const queryClient = useQueryClient();
  const query = useQuery({
    queryKey: tricountKeys.group(groupId ?? ''),
    queryFn: () => tricountApi.getGroup(groupId!),
    enabled: Boolean(groupId),
    refetchInterval: 30_000,
    retry: false,
  });
  useEffect(() => {
    if (query.dataUpdatedAt) queryClient.invalidateQueries({ queryKey: tricountKeys.notifications });
  }, [query.dataUpdatedAt, queryClient]);
  return query;
}

/** The bell in the header: news from every group, checked every minute */
export function useTricountNotifications() {
  return useQuery({
    queryKey: tricountKeys.notifications,
    queryFn: tricountApi.listNotifications,
    refetchInterval: 60_000,
    refetchOnWindowFocus: true,
  });
}

export function useMarkTricountNotificationsSeen() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (groupId?: string) => tricountApi.markNotificationsSeen(groupId),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: tricountKeys.notifications }),
  });
}

/**
 * Entries and members also rewrite Dashboard expenses (budget, totals, charts),
 * so every cached query is marked stale, not only the Tricount ones.
 */
function useInvalidateAll() {
  const queryClient = useQueryClient();
  return () => queryClient.invalidateQueries();
}

export function useCreateTricountGroup() {
  const invalidate = useInvalidateAll();
  return useMutation({
    mutationFn: (data: CreateTricountGroupDTO) => tricountApi.createGroup(data),
    onSuccess: invalidate,
  });
}

export function useRenameTricountGroup(groupId: string) {
  const invalidate = useInvalidateAll();
  return useMutation({
    mutationFn: (name: string) => tricountApi.renameGroup(groupId, name),
    onSuccess: invalidate,
  });
}

export function useUpdateTricountGroupNote(groupId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (note: string | null) => tricountApi.updateGroupNote(groupId, note),
    // The note touches no Dashboard data: refresh only the Tricount queries
    onSuccess: () => queryClient.invalidateQueries({ queryKey: tricountKeys.all }),
  });
}

export function useDeleteTricountGroup() {
  const invalidate = useInvalidateAll();
  return useMutation({
    mutationFn: (groupId: string) => tricountApi.deleteGroup(groupId),
    onSuccess: invalidate,
  });
}

export function useAddTricountMember(groupId: string) {
  const invalidate = useInvalidateAll();
  return useMutation({
    mutationFn: (data: CreateTricountMemberDTO) => tricountApi.addMember(groupId, data),
    onSuccess: invalidate,
  });
}

export function useUpdateTricountMember(groupId: string) {
  const invalidate = useInvalidateAll();
  return useMutation({
    mutationFn: ({ memberId, data }: { memberId: string; data: UpdateTricountMemberDTO }) =>
      tricountApi.updateMember(groupId, memberId, data),
    onSuccess: invalidate,
  });
}

export function useRemoveTricountMember(groupId: string) {
  const invalidate = useInvalidateAll();
  return useMutation({
    mutationFn: (memberId: string) => tricountApi.removeMember(groupId, memberId),
    onSuccess: invalidate,
  });
}

export function useSaveTricountEntry(groupId: string) {
  const invalidate = useInvalidateAll();
  return useMutation({
    mutationFn: async ({
      entryId,
      data,
      receipt = { kind: 'keep' },
    }: {
      entryId?: string;
      data: TricountEntryInputDTO;
      receipt?: ReceiptChange;
    }): Promise<{ receiptError: string | null }> => {
      let id = entryId;
      if (id) await tricountApi.updateEntry(groupId, id, data);
      else id = (await tricountApi.createEntry(groupId, data)).id;
      // The expense is saved by now: a failed photo must not make the sheet
      // look unsaved, or a second tap on Salva would add the expense twice
      try {
        if (receipt.kind === 'set') await tricountApi.uploadReceipt(groupId, id, receipt.upload);
        if (receipt.kind === 'remove') await tricountApi.deleteReceipt(groupId, id);
        return { receiptError: null };
      } catch (error) {
        return { receiptError: error instanceof Error ? error.message : 'Errore sconosciuto' };
      }
    },
    onSettled: invalidate,
  });
}

export function useDeleteTricountEntry(groupId: string) {
  const invalidate = useInvalidateAll();
  return useMutation({
    mutationFn: (entryId: string) => tricountApi.deleteEntry(groupId, entryId),
    onSuccess: invalidate,
  });
}

export function useInviteTricountMember(groupId: string) {
  return useMutation({
    mutationFn: (memberId: string) => tricountApi.inviteMember(groupId, memberId),
  });
}
