import type { DaikinConnectDTO, DaikinStateDTO, UpdateDaikinSettingsDTO, UpdateDaikinUnitDTO } from '@budget/shared';
import { fetchApi } from './api';
import { homeQuery } from './homeMonitorApi';

const send = (method: 'POST' | 'PUT' | 'PATCH', body?: unknown): RequestInit => ({
  method,
  ...(body === undefined ? {} : { body: JSON.stringify(body) }),
});

/** homeId: a house shared with the viewer, whose owner's units these are */
export const daikinApi = {
  get: (homeId?: string) => fetchApi<DaikinStateDTO>(`/daikin${homeQuery(homeId)}`),
  connect: () => fetchApi<DaikinConnectDTO>('/daikin/connect', send('POST')),
  refresh: (homeId?: string) => fetchApi<void>(`/daikin/refresh${homeQuery(homeId)}`, send('POST')),
  updateUnit: (id: string, data: UpdateDaikinUnitDTO, homeId?: string) =>
    fetchApi<void>(`/daikin/units/${encodeURIComponent(id)}${homeQuery(homeId)}`, send('PATCH', data)),
  updateSettings: (data: UpdateDaikinSettingsDTO) => fetchApi<void>('/daikin/settings', send('PUT', data)),
  disconnect: () => fetchApi<void>('/daikin', { method: 'DELETE' }),
};
