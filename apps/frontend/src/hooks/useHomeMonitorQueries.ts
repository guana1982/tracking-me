import { createContext, useContext } from 'react';
import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { HomeContactInputDTO, HomeDeviceRole, UpdateHomeMonitorDTO } from '@budget/shared';
import { ApiError } from '../lib/api';
import { homeMonitorApi } from '../lib/homeMonitorApi';

/** The shared house being looked at; undefined for the viewer's own */
export const HomeIdContext = createContext<string | undefined>(undefined);
export const useHomeId = () => useContext(HomeIdContext);

export const homeMonitorKeys = {
  all: ['home-monitor'] as const,
  homes: ['home-monitor', 'homes'] as const,
  state: (homeId?: string) => ['home-monitor', 'state', homeId ?? 'own'] as const,
  energy: (month: string) => ['home-monitor', 'energy', month] as const,
  history: (days: number, homeId?: string) => ['home-monitor', 'history', homeId ?? 'own', days] as const,
};

/** Polls while open: the state changes on its own */
export function useHomeMonitor() {
  const homeId = useHomeId();
  return useQuery({
    queryKey: homeMonitorKeys.state(homeId),
    queryFn: () => homeMonitorApi.get(homeId),
    // Quicker while a plug is carrying out a command
    refetchInterval: (query) => (query.state.data?.devices.some((d) => d.switchingTo !== null) ? 1_500 : 15_000),
    // A house no longer shared stays gone: no point asking again
    retry: (count, error) => !(error instanceof ApiError && error.code === 'NOT_FOUND') && count < 3,
  });
}

export function useHomes() {
  return useQuery({ queryKey: homeMonitorKeys.homes, queryFn: homeMonitorApi.homes, staleTime: 60_000 });
}

/** Only for the viewer's own house */
export function useHomeEnergy(month: string) {
  return useQuery({
    queryKey: homeMonitorKeys.energy(month),
    queryFn: () => homeMonitorApi.energy(month),
    placeholderData: keepPreviousData,
    refetchInterval: 60_000,
  });
}

export function useHomeOutages(days: number) {
  const homeId = useHomeId();
  return useQuery({
    queryKey: homeMonitorKeys.history(days, homeId),
    queryFn: () => homeMonitorApi.history(days, homeId),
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
export const useProtectPlug = () =>
  useHomeMutation(({ role, alwaysOn }: { role: HomeDeviceRole; alwaysOn: boolean }) => homeMonitorApi.protectPlug(role, alwaysOn));
export const useSwitchPlug = () =>
  useHomeMutation(({ role, on }: { role: HomeDeviceRole; on: boolean }) => homeMonitorApi.switchPlug(role, on));
export const useSetOutageNote = () =>
  useHomeMutation(({ id, note }: { id: string; note: string | null }) => homeMonitorApi.setNote(id, note));
export const useDeleteOutage = () => useHomeMutation((id: string) => homeMonitorApi.deleteOutage(id));
export const useSaveHomeContact = () =>
  useHomeMutation(({ id, data }: { id?: string; data: HomeContactInputDTO }) =>
    id ? homeMonitorApi.updateContact(id, data) : homeMonitorApi.addContact(data)
  );
export const useRemoveHomeContact = () => useHomeMutation((id: string) => homeMonitorApi.removeContact(id));
export const useResendHomeInvite = () => useHomeMutation((id: string) => homeMonitorApi.resendInvite(id));
export const useSendHomeTestEmail = () =>
  useMutation({ mutationFn: (contactId?: string) => homeMonitorApi.sendTestEmail(contactId) });
