import type {
  HomeContactInputDTO,
  HomeContactSavedDTO,
  HomeDeviceRole,
  HomeEnergyDTO,
  HomeInviteResultDTO,
  HomeMonitorDTO,
  HomeOutageHistoryDTO,
  HomeSummaryDTO,
  HomeTestEmailResultDTO,
  UpdateHomeContactDTO,
  UpdateHomeMonitorDTO,
} from '@budget/shared';
import { fetchApi } from './api';

const send = (method: 'POST' | 'PUT', body: unknown): RequestInit => ({ method, body: JSON.stringify(body) });
const remove: RequestInit = { method: 'DELETE' };
const contact = (id: string) => `/home-monitor/contacts/${encodeURIComponent(id)}`;
const outage = (id: string) => `/home-monitor/outages/${encodeURIComponent(id)}`;

/** `home=<id>` for a house shared with the viewer; nothing for their own */
export const homeQuery = (homeId: string | undefined, join: '?' | '&' = '?') =>
  homeId ? `${join}home=${encodeURIComponent(homeId)}` : '';

export const homeMonitorApi = {
  get: (homeId?: string) => fetchApi<HomeMonitorDTO>(`/home-monitor${homeQuery(homeId)}`),
  homes: () => fetchApi<HomeSummaryDTO[]>('/home-monitor/homes'),
  update: (data: UpdateHomeMonitorDTO) => fetchApi<void>('/home-monitor', send('PUT', data)),
  history: (days: number, homeId?: string) =>
    fetchApi<HomeOutageHistoryDTO>(`/home-monitor/outages?days=${days}${homeQuery(homeId, '&')}`),
  energy: (month: string) => fetchApi<HomeEnergyDTO>(`/home-monitor/energy?month=${month}`),
  protectPlug: (role: HomeDeviceRole, alwaysOn: boolean) =>
    fetchApi<void>(`/home-monitor/plugs/${role}`, send('PUT', { alwaysOn })),
  switchPlug: (role: HomeDeviceRole, on: boolean) =>
    fetchApi<void>(`/home-monitor/plugs/${role}/switch`, send('POST', { on })),
  setNote: (id: string, note: string | null) => fetchApi<void>(outage(id), send('PUT', { note })),
  deleteOutage: (id: string) => fetchApi<void>(outage(id), remove),
  addContact: (data: HomeContactInputDTO) =>
    fetchApi<HomeContactSavedDTO>('/home-monitor/contacts', send('POST', data)),
  updateContact: (id: string, data: UpdateHomeContactDTO) =>
    fetchApi<HomeContactSavedDTO>(contact(id), send('PUT', data)),
  removeContact: (id: string) => fetchApi<void>(contact(id), remove),
  resendInvite: (id: string) => fetchApi<HomeInviteResultDTO>(`${contact(id)}/invite`, send('POST', {})),
  sendTestEmail: (contactId?: string) =>
    fetchApi<HomeTestEmailResultDTO>('/home-monitor/test-email', send('POST', contactId ? { contactId } : {})),
};
