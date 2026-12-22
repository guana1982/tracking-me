import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { UpdateDaikinSettingsDTO, UpdateDaikinUnitDTO } from '@budget/shared';
import { daikinApi } from '../lib/daikinApi';

export const daikinKeys = { state: ['daikin'] as const };

/** Reads our database only: the server talks to Daikin on its own schedule */
export function useDaikin() {
  return useQuery({ queryKey: daikinKeys.state, queryFn: daikinApi.get, refetchInterval: 60_000 });
}

function useDaikinMutation<TInput>(mutationFn: (input: TInput) => Promise<unknown>) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn,
    // Also after a failure: part of a change may have gone through
    onSettled: () => queryClient.invalidateQueries({ queryKey: daikinKeys.state }),
  });
}

export const useConnectDaikin = () =>
  useMutation({
    mutationFn: daikinApi.connect,
    onSuccess: ({ url }) => window.location.assign(url),
  });
export const useRefreshDaikin = () => useDaikinMutation(() => daikinApi.refresh());
export const useUpdateDaikinUnit = () =>
  useDaikinMutation(({ id, data }: { id: string; data: UpdateDaikinUnitDTO }) => daikinApi.updateUnit(id, data));
export const useUpdateDaikinSettings = () =>
  useDaikinMutation((data: UpdateDaikinSettingsDTO) => daikinApi.updateSettings(data));
export const useDisconnectDaikin = () => useDaikinMutation(() => daikinApi.disconnect());
