import type {
  CreateTricountGroupDTO,
  CreateTricountMemberDTO,
  TricountEntryInputDTO,
  TricountGroupCreatedDTO,
  TricountInviteResultDTO,
  TricountMemberCreatedDTO,
  TricountGroupDTO,
  TricountGroupSummaryDTO,
  TricountNotificationsDTO,
  TricountReceiptDTO,
  UpdateTricountMemberDTO,
  UploadTricountReceiptDTO,
} from '@budget/shared';
import { ApiError, fetchApi } from './api';
import { useAuthStore } from '../stores/authStore';

const API_BASE = import.meta.env.VITE_API_URL || '';

const id = (value: string) => encodeURIComponent(value);
const post = (body: unknown): RequestInit => ({ method: 'POST', body: JSON.stringify(body) });
const put = (body: unknown): RequestInit => ({ method: 'PUT', body: JSON.stringify(body) });
const remove: RequestInit = { method: 'DELETE' };
const group = (groupId: string) => `/tricount/groups/${id(groupId)}`;

export const tricountApi = {
  listNotifications: () => fetchApi<TricountNotificationsDTO>('/tricount/notifications'),
  markNotificationsSeen: (groupId?: string) =>
    fetchApi<void>('/tricount/notifications/seen', post(groupId ? { groupId } : {})),

  listGroups: () => fetchApi<TricountGroupSummaryDTO[]>('/tricount/groups'),
  getGroup: (groupId: string) => fetchApi<TricountGroupDTO>(group(groupId)),
  createGroup: (data: CreateTricountGroupDTO) => fetchApi<TricountGroupCreatedDTO>('/tricount/groups', post(data)),
  renameGroup: (groupId: string, name: string) => fetchApi<void>(group(groupId), put({ name })),
  updateGroupNote: (groupId: string, note: string | null) =>
    fetchApi<void>(`${group(groupId)}/note`, put({ note })),
  deleteGroup: (groupId: string) => fetchApi<void>(group(groupId), remove),

  addMember: (groupId: string, data: CreateTricountMemberDTO) =>
    fetchApi<TricountMemberCreatedDTO>(`${group(groupId)}/members`, post(data)),
  updateMember: (groupId: string, memberId: string, data: UpdateTricountMemberDTO) =>
    fetchApi<{ invite: TricountInviteResultDTO | null }>(`${group(groupId)}/members/${id(memberId)}`, put(data)),
  inviteMember: (groupId: string, memberId: string) =>
    fetchApi<TricountInviteResultDTO>(`${group(groupId)}/members/${id(memberId)}/invite`, post({})),
  removeMember: (groupId: string, memberId: string) =>
    fetchApi<void>(`${group(groupId)}/members/${id(memberId)}`, remove),

  createEntry: (groupId: string, data: TricountEntryInputDTO) =>
    fetchApi<{ id: string }>(`${group(groupId)}/entries`, post(data)),
  updateEntry: (groupId: string, entryId: string, data: TricountEntryInputDTO) =>
    fetchApi<void>(`${group(groupId)}/entries/${id(entryId)}`, put(data)),
  deleteEntry: (groupId: string, entryId: string) =>
    fetchApi<void>(`${group(groupId)}/entries/${id(entryId)}`, remove),

  uploadReceipt: (groupId: string, entryId: string, data: UploadTricountReceiptDTO) =>
    fetchApi<TricountReceiptDTO>(`${group(groupId)}/entries/${id(entryId)}/receipt`, put(data)),
  deleteReceipt: (groupId: string, entryId: string) =>
    fetchApi<void>(`${group(groupId)}/entries/${id(entryId)}/receipt`, remove),

  /**
   * Not fetchApi: the answer is an image, not JSON, and an <img src> cannot
   * carry the Authorization header - so it is fetched here and shown as a blob
   */
  fetchReceipt: async (groupId: string, entryId: string): Promise<Blob> => {
    const token = useAuthStore.getState().token;
    const response = await fetch(`${API_BASE}/api${group(groupId)}/entries/${id(entryId)}/receipt`, {
      headers: token ? { Authorization: `Bearer ${token}` } : {},
      credentials: 'include',
    });
    if (!response.ok) throw new ApiError('Impossibile caricare lo scontrino', 'DOWNLOAD_ERROR');
    return response.blob();
  },
};
