import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { UpdateDaikinSettingsDTO, UpdateDaikinUnitDTO } from '@budget/shared';
import { daikinApi } from '../lib/daikinApi';
import { useHomeId } from './useHomeMonitorQueries';

export const daikinKeys = {
  all: ['daikin'] as const,
  state: (homeId?: string) => ['daikin', homeId ?? 'own'] as const,
};

/** Reads our database only: the server talks to Daikin on its own schedule */
export function useDaikin() {
  const homeId = useHomeId();
  return useQuery({ queryKey: daikinKeys.state(homeId), queryFn: () => daikinApi.get(homeId), refetchInterval: 60_000 });
}

function useDaikinMutation<TInput>(mutationFn: (input: TInput) => Promise<unknown>) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn,
    // Also after a failure: part of a change may have gone through
    onSettled: () => queryClient.invalidateQueries({ queryKey: daikinKeys.all }),
  });
}

export const useConnectDaikin = () =>
  useMutation({
    mutationFn: daikinApi.connect,
    onSuccess: ({ url }) => window.location.assign(url),
  });
export const useRefreshDaikin = () => {
  const homeId = useHomeId();
  return useDaikinMutation(() => daikinApi.refresh(homeId));
};
export const useUpdateDaikinUnit = () => {
  const homeId = useHomeId();
  return useDaikinMutation(({ id, data }: { id: string; data: UpdateDaikinUnitDTO }) =>
    daikinApi.updateUnit(id, data, homeId)
  );
};
export const useUpdateDaikinSettings = () =>
  useDaikinMutation((data: UpdateDaikinSettingsDTO) => daikinApi.updateSettings(data));
export const useDisconnectDaikin = () => useDaikinMutation(() => daikinApi.disconnect());
