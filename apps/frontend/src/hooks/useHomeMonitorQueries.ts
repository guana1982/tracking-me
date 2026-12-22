import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { HomeContactInputDTO, UpdateHomeMonitorDTO } from '@budget/shared';
import { homeMonitorApi } from '../lib/homeMonitorApi';

export const homeMonitorKeys = {
  all: ['home-monitor'] as const,
  state: ['home-monitor', 'state'] as const,
  history: (days: number) => ['home-monitor', 'history', days] as const,
};

/** Polls while open: the state changes on its own */
export function useHomeMonitor() {
  return useQuery({ queryKey: homeMonitorKeys.state, queryFn: homeMonitorApi.get, refetchInterval: 15_000 });
}

export function useHomeOutages(days: number) {
  return useQuery({
    queryKey: homeMonitorKeys.history(days),
    queryFn: () => homeMonitorApi.history(days),
    placeholderData: keepPreviousData,
    refetchInterval: 30_000,
  });
}

function useHomeMutation<TInput, TResult>(mutationFn: (input: TInput) => Promise<TResult>) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn,
    onSuccess: () => queryClient.invalidateQueries({ queryKey: homeMonitorKeys.all }),
  });
}

export const useUpdateHomeMonitor = () => useHomeMutation((data: UpdateHomeMonitorDTO) => homeMonitorApi.update(data));
export const useSetOutageNote = () =>
  useHomeMutation(({ id, note }: { id: string; note: string | null }) => homeMonitorApi.setNote(id, note));
export const useDeleteOutage = () => useHomeMutation((id: string) => homeMonitorApi.deleteOutage(id));
export const useSaveHomeContact = () =>
  useHomeMutation(async ({ id, data }: { id?: string; data: HomeContactInputDTO }) => {
    if (id) await homeMonitorApi.updateContact(id, data);
    else await homeMonitorApi.addContact(data);
  });
export const useRemoveHomeContact = () => useHomeMutation((id: string) => homeMonitorApi.removeContact(id));
export const useSendHomeTestEmail = () =>
  useMutation({ mutationFn: (contactId?: string) => homeMonitorApi.sendTestEmail(contactId) });
