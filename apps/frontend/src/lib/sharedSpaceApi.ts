import type {
  CreateSharedSpaceDTO,
  CreateSharedSpaceMemberDTO,
  CreateSharedSpaceNodeDTO,
  SharedSpaceCreatedDTO,
  SharedSpaceDTO,
  SharedSpaceInviteResultDTO,
  SharedSpaceItemDTO,
  SharedSpaceMemberCreatedDTO,
  SharedSpaceNoteSavedDTO,
  SharedSpaceNotificationsDTO,
  SharedSpaceSummaryDTO,
  UpdateSharedSpaceNodeDTO,
  UpdateSharedSpaceTodoDTO,
  UploadSharedSpaceFileDTO,
} from '@budget/shared';
import { ApiError, fetchApi } from './api';
import { useAuthStore } from '../stores/authStore';

const API_BASE = import.meta.env.VITE_API_URL || '';
const id = (value: string) => encodeURIComponent(value);
const post = (body: unknown): RequestInit => ({ method: 'POST', body: JSON.stringify(body) });
const put = (body: unknown): RequestInit => ({ method: 'PUT', body: JSON.stringify(body) });
const remove: RequestInit = { method: 'DELETE' };
const space = (spaceId: string) => `/shared-spaces/${id(spaceId)}`;
const node = (spaceId: string, nodeId: string) => `${space(spaceId)}/nodes/${id(nodeId)}`;

export const sharedSpaceApi = {
  listNotifications: () => fetchApi<SharedSpaceNotificationsDTO>('/shared-spaces/notifications'),
  markNotificationsSeen: (spaceId?: string) =>
    fetchApi<void>('/shared-spaces/notifications/seen', post(spaceId ? { spaceId } : {})),

  list: () => fetchApi<SharedSpaceSummaryDTO[]>('/shared-spaces'),
  get: (spaceId: string) => fetchApi<SharedSpaceDTO>(space(spaceId)),
  create: (data: CreateSharedSpaceDTO) => fetchApi<SharedSpaceCreatedDTO>('/shared-spaces', post(data)),
  rename: (spaceId: string, name: string) => fetchApi<void>(space(spaceId), put({ name })),
  delete: (spaceId: string) => fetchApi<void>(space(spaceId), remove),

  addMember: (spaceId: string, data: CreateSharedSpaceMemberDTO) =>
    fetchApi<SharedSpaceMemberCreatedDTO>(`${space(spaceId)}/members`, post(data)),
  inviteMember: (spaceId: string, memberId: string) =>
    fetchApi<SharedSpaceInviteResultDTO>(`${space(spaceId)}/members/${id(memberId)}/invite`, post({})),
  removeMember: (spaceId: string, memberId: string) =>
    fetchApi<void>(`${space(spaceId)}/members/${id(memberId)}`, remove),

  createNode: (spaceId: string, data: CreateSharedSpaceNodeDTO) =>
    fetchApi<{ id: string }>(`${space(spaceId)}/nodes`, post(data)),
  getNode: (spaceId: string, nodeId: string) => fetchApi<SharedSpaceItemDTO>(node(spaceId, nodeId)),
  updateNode: (spaceId: string, nodeId: string, data: UpdateSharedSpaceNodeDTO) =>
    fetchApi<void>(node(spaceId, nodeId), put(data)),
  deleteNode: (spaceId: string, nodeId: string) => fetchApi<void>(node(spaceId, nodeId), remove),

  uploadFile: (spaceId: string, data: UploadSharedSpaceFileDTO) =>
    fetchApi<{ id: string }>(`${space(spaceId)}/files`, post(data)),
  /**
   * Not fetchApi: the answer is the file, not JSON, and an <img src> or a link
   * cannot carry the Authorization header - so it is fetched here as a blob
   */
  fetchFile: async (spaceId: string, nodeId: string): Promise<Blob> => {
    const token = useAuthStore.getState().token;
    const response = await fetch(`${API_BASE}/api${node(spaceId, nodeId)}/file`, {
      headers: token ? { Authorization: `Bearer ${token}` } : {},
      credentials: 'include',
    });
    if (!response.ok) throw new ApiError('Impossibile scaricare il file', 'DOWNLOAD_ERROR');
    return response.blob();
  },

  saveNote: (spaceId: string, nodeId: string, content: string, version: number) =>
    fetchApi<SharedSpaceNoteSavedDTO>(`${node(spaceId, nodeId)}/note`, put({ content, version })),

  addTodo: (spaceId: string, nodeId: string, text: string) =>
    fetchApi<{ id: string }>(`${node(spaceId, nodeId)}/todos`, post({ text })),
  updateTodo: (spaceId: string, nodeId: string, itemId: string, data: UpdateSharedSpaceTodoDTO) =>
    fetchApi<void>(`${node(spaceId, nodeId)}/todos/${id(itemId)}`, put(data)),
  deleteTodo: (spaceId: string, nodeId: string, itemId: string) =>
    fetchApi<void>(`${node(spaceId, nodeId)}/todos/${id(itemId)}`, remove),
  clearDoneTodos: (spaceId: string, nodeId: string) =>
    fetchApi<{ deleted: number }>(`${node(spaceId, nodeId)}/todos/clear-done`, post({})),
};
