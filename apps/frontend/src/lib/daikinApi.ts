import type { DaikinConnectDTO, DaikinStateDTO, UpdateDaikinSettingsDTO, UpdateDaikinUnitDTO } from '@budget/shared';
import { fetchApi } from './api';

const send = (method: 'POST' | 'PUT' | 'PATCH', body?: unknown): RequestInit => ({
  method,
  ...(body === undefined ? {} : { body: JSON.stringify(body) }),
});

export const daikinApi = {
  get: () => fetchApi<DaikinStateDTO>('/daikin'),
  connect: () => fetchApi<DaikinConnectDTO>('/daikin/connect', send('POST')),
  refresh: () => fetchApi<void>('/daikin/refresh', send('POST')),
  updateUnit: (id: string, data: UpdateDaikinUnitDTO) =>
    fetchApi<void>(`/daikin/units/${encodeURIComponent(id)}`, send('PATCH', data)),
  updateSettings: (data: UpdateDaikinSettingsDTO) => fetchApi<void>('/daikin/settings', send('PUT', data)),
  disconnect: () => fetchApi<void>('/daikin', { method: 'DELETE' }),
};
