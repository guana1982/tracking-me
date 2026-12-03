import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type {
  CreateTricountGroupDTO,
  CreateTricountMemberDTO,
  TricountEntryInputDTO,
  UpdateTricountMemberDTO,
} from '@budget/shared';
import { tricountApi } from '../lib/tricountApi';

const tricountKeys = {
  all: ['tricount'] as const,
  groups: ['tricount', 'groups'] as const,
  group: (groupId: string) => ['tricount', 'group', groupId] as const,
};

export function useTricountGroups() {
  return useQuery({ queryKey: tricountKeys.groups, queryFn: tricountApi.listGroups });
}

/** Polls while open so the other person's new expenses show up without a reload */
export function useTricountGroup(groupId: string | undefined) {
  return useQuery({
    queryKey: tricountKeys.group(groupId ?? ''),
    queryFn: () => tricountApi.getGroup(groupId!),
    enabled: Boolean(groupId),
    refetchInterval: 30_000,
    retry: false,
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
    mutationFn: async ({ entryId, data }: { entryId?: string; data: TricountEntryInputDTO }) => {
      if (entryId) await tricountApi.updateEntry(groupId, entryId, data);
      else await tricountApi.createEntry(groupId, data);
    },
    onSuccess: invalidate,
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
