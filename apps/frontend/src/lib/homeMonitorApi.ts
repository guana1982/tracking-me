import type {
  HomeContactDTO,
  HomeContactInputDTO,
  HomeMonitorDTO,
  HomeOutageHistoryDTO,
  HomeTestEmailResultDTO,
  UpdateHomeContactDTO,
  UpdateHomeMonitorDTO,
} from '@budget/shared';
import { fetchApi } from './api';

const send = (method: 'POST' | 'PUT', body: unknown): RequestInit => ({ method, body: JSON.stringify(body) });
const remove: RequestInit = { method: 'DELETE' };
const contact = (id: string) => `/home-monitor/contacts/${encodeURIComponent(id)}`;
const outage = (id: string) => `/home-monitor/outages/${encodeURIComponent(id)}`;

export const homeMonitorApi = {
  get: () => fetchApi<HomeMonitorDTO>('/home-monitor'),
  update: (data: UpdateHomeMonitorDTO) => fetchApi<void>('/home-monitor', send('PUT', data)),
  history: (days: number) => fetchApi<HomeOutageHistoryDTO>(`/home-monitor/outages?days=${days}`),
  setNote: (id: string, note: string | null) => fetchApi<void>(outage(id), send('PUT', { note })),
  deleteOutage: (id: string) => fetchApi<void>(outage(id), remove),
  addContact: (data: HomeContactInputDTO) =>
    fetchApi<HomeContactDTO>('/home-monitor/contacts', send('POST', data)),
  updateContact: (id: string, data: UpdateHomeContactDTO) => fetchApi<void>(contact(id), send('PUT', data)),
  removeContact: (id: string) => fetchApi<void>(contact(id), remove),
  sendTestEmail: (contactId?: string) =>
    fetchApi<HomeTestEmailResultDTO>('/home-monitor/test-email', send('POST', contactId ? { contactId } : {})),
};
