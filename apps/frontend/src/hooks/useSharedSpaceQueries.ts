import { useEffect } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type {
  CreateSharedSpaceDTO,
  CreateSharedSpaceMemberDTO,
  CreateSharedSpaceNodeDTO,
  SharedSpaceItemDTO,
  UpdateSharedSpaceNodeDTO,
  UpdateSharedSpaceTodoDTO,
  UploadSharedSpaceFileDTO,
} from '@budget/shared';
import { sharedSpaceApi } from '../lib/sharedSpaceApi';

export const sharedSpaceKeys = {
  all: ['shared-spaces'] as const,
  list: ['shared-spaces', 'list'] as const,
  space: (spaceId: string) => ['shared-spaces', 'space', spaceId] as const,
  node: (spaceId: string, nodeId: string) => ['shared-spaces', 'node', spaceId, nodeId] as const,
  notifications: ['shared-spaces', 'notifications'] as const,
  file: (spaceId: string, nodeId: string) => ['shared-spaces', 'file', spaceId, nodeId] as const,
};

export function useSharedSpaces() {
  return useQuery({ queryKey: sharedSpaceKeys.list, queryFn: sharedSpaceApi.list });
}

/** Each load marks the space as read on the server, so the bell is refreshed after it */
export function useSharedSpace(spaceId: string | undefined) {
  const queryClient = useQueryClient();
  const query = useQuery({
    queryKey: sharedSpaceKeys.space(spaceId ?? ''),
    queryFn: () => sharedSpaceApi.get(spaceId!),
    enabled: Boolean(spaceId),
    refetchInterval: 30_000,
    retry: false,
  });
  useEffect(() => {
    if (query.dataUpdatedAt) queryClient.invalidateQueries({ queryKey: sharedSpaceKeys.notifications });
  }, [query.dataUpdatedAt, queryClient]);
  return query;
}

/** A note or a list, polled while open so what the others write shows up without a reload */
export function useSharedSpaceNode(spaceId: string, nodeId: string | undefined, enabled = true) {
  return useQuery({
    queryKey: sharedSpaceKeys.node(spaceId, nodeId ?? ''),
    queryFn: () => sharedSpaceApi.getNode(spaceId, nodeId!),
    enabled: Boolean(nodeId) && enabled,
    refetchInterval: 15_000,
    retry: false,
  });
}

export function useSharedSpaceNotifications() {
  return useQuery({
    queryKey: sharedSpaceKeys.notifications,
    queryFn: sharedSpaceApi.listNotifications,
    refetchInterval: 60_000,
    refetchOnWindowFocus: true,
  });
}

export function useMarkSharedSpaceNotificationsSeen() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (spaceId?: string) => sharedSpaceApi.markNotificationsSeen(spaceId),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: sharedSpaceKeys.notifications }),
  });
}

function useInvalidate() {
  const queryClient = useQueryClient();
  return () => queryClient.invalidateQueries({ queryKey: sharedSpaceKeys.all });
}

export function useCreateSharedSpace() {
  const invalidate = useInvalidate();
  return useMutation({ mutationFn: (data: CreateSharedSpaceDTO) => sharedSpaceApi.create(data), onSuccess: invalidate });
}

export function useRenameSharedSpace(spaceId: string) {
  const invalidate = useInvalidate();
  return useMutation({ mutationFn: (name: string) => sharedSpaceApi.rename(spaceId, name), onSuccess: invalidate });
}

export function useDeleteSharedSpace() {
  const invalidate = useInvalidate();
  return useMutation({ mutationFn: (spaceId: string) => sharedSpaceApi.delete(spaceId), onSuccess: invalidate });
}

export function useAddSharedSpaceMember(spaceId: string) {
  const invalidate = useInvalidate();
  return useMutation({
    mutationFn: (data: CreateSharedSpaceMemberDTO) => sharedSpaceApi.addMember(spaceId, data),
    onSuccess: invalidate,
  });
}

export function useInviteSharedSpaceMember(spaceId: string) {
  return useMutation({ mutationFn: (memberId: string) => sharedSpaceApi.inviteMember(spaceId, memberId) });
}

export function useRemoveSharedSpaceMember(spaceId: string) {
  const invalidate = useInvalidate();
  return useMutation({
    mutationFn: (memberId: string) => sharedSpaceApi.removeMember(spaceId, memberId),
    onSuccess: invalidate,
  });
}

export function useCreateSharedSpaceNode(spaceId: string) {
  const invalidate = useInvalidate();
  return useMutation({
    mutationFn: (data: CreateSharedSpaceNodeDTO) => sharedSpaceApi.createNode(spaceId, data),
    onSuccess: invalidate,
  });
}

export function useUpdateSharedSpaceNode(spaceId: string) {
  const invalidate = useInvalidate();
  return useMutation({
    mutationFn: ({ nodeId, data }: { nodeId: string; data: UpdateSharedSpaceNodeDTO }) =>
      sharedSpaceApi.updateNode(spaceId, nodeId, data),
    onSuccess: invalidate,
  });
}

export function useDeleteSharedSpaceNode(spaceId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (nodeId: string) => sharedSpaceApi.deleteNode(spaceId, nodeId),
    onSuccess: (_, nodeId) => {
      queryClient.removeQueries({ queryKey: sharedSpaceKeys.node(spaceId, nodeId) });
      return queryClient.invalidateQueries({ queryKey: sharedSpaceKeys.space(spaceId) });
    },
  });
}

/** The editor keeps its own text; on success only the cached version moves on */
export function useSaveSharedSpaceNote(spaceId: string, nodeId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ content, version }: { content: string; version: number }) =>
      sharedSpaceApi.saveNote(spaceId, nodeId, content, version),
    onSuccess: (saved, { content }) => {
      queryClient.setQueryData<SharedSpaceItemDTO>(sharedSpaceKeys.node(spaceId, nodeId), (old) =>
        old ? { ...old, content, version: saved.version, updatedAt: saved.updatedAt } : old
      );
    },
  });
}

/** Todo changes refresh the list and the tree (its "3 da fare" counter) */
function useTodoMutation<T>(spaceId: string, nodeId: string, mutationFn: (vars: T) => Promise<unknown>) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn,
    onSettled: () =>
      Promise.all([
        queryClient.invalidateQueries({ queryKey: sharedSpaceKeys.node(spaceId, nodeId) }),
        queryClient.invalidateQueries({ queryKey: sharedSpaceKeys.space(spaceId) }),
      ]),
  });
}

export function useAddSharedSpaceTodo(spaceId: string, nodeId: string) {
  return useTodoMutation(spaceId, nodeId, (text: string) => sharedSpaceApi.addTodo(spaceId, nodeId, text));
}

export function useUpdateSharedSpaceTodo(spaceId: string, nodeId: string) {
  const queryClient = useQueryClient();
  const key = sharedSpaceKeys.node(spaceId, nodeId);
  const mutation = useTodoMutation(spaceId, nodeId, ({ itemId, data }: { itemId: string; data: UpdateSharedSpaceTodoDTO }) =>
    sharedSpaceApi.updateTodo(spaceId, nodeId, itemId, data)
  );
  /** Ticks show at once; the refetch afterwards brings the server's truth */
  return {
    ...mutation,
    mutate: (vars: { itemId: string; data: UpdateSharedSpaceTodoDTO }) => {
      queryClient.setQueryData<SharedSpaceItemDTO>(key, (old) =>
        old ? { ...old, todos: old.todos.map((t) => (t.id === vars.itemId ? { ...t, ...vars.data } : t)) } : old
      );
      mutation.mutate(vars);
    },
  };
}

export function useDeleteSharedSpaceTodo(spaceId: string, nodeId: string) {
  return useTodoMutation(spaceId, nodeId, (itemId: string) => sharedSpaceApi.deleteTodo(spaceId, nodeId, itemId));
}

export function useClearDoneSharedSpaceTodos(spaceId: string, nodeId: string) {
  return useTodoMutation(spaceId, nodeId, () => sharedSpaceApi.clearDoneTodos(spaceId, nodeId));
}

export function useUploadSharedSpaceFile(spaceId: string) {
  const invalidate = useInvalidate();
  return useMutation({
    mutationFn: (data: UploadSharedSpaceFileDTO) => sharedSpaceApi.uploadFile(spaceId, data),
    onSuccess: invalidate,
  });
}

/** The file's bytes, fetched once per opening (files never change after upload) */
export function useSharedSpaceFileBlob(spaceId: string, nodeId: string, enabled: boolean) {
  return useQuery({
    queryKey: sharedSpaceKeys.file(spaceId, nodeId),
    queryFn: () => sharedSpaceApi.fetchFile(spaceId, nodeId),
    enabled,
    staleTime: Infinity,
    gcTime: 60_000,
    retry: false,
  });
}
