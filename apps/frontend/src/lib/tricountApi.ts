import type {
  CreateTricountGroupDTO,
  CreateTricountMemberDTO,
  TricountEntryInputDTO,
  TricountGroupCreatedDTO,
  TricountInviteResultDTO,
  TricountMemberCreatedDTO,
  TricountGroupDTO,
  TricountGroupSummaryDTO,
  UpdateTricountMemberDTO,
} from '@budget/shared';
import { fetchApi } from './api';

const id = (value: string) => encodeURIComponent(value);
const post = (body: unknown): RequestInit => ({ method: 'POST', body: JSON.stringify(body) });
const put = (body: unknown): RequestInit => ({ method: 'PUT', body: JSON.stringify(body) });
const remove: RequestInit = { method: 'DELETE' };
const group = (groupId: string) => `/tricount/groups/${id(groupId)}`;

export const tricountApi = {
  listGroups: () => fetchApi<TricountGroupSummaryDTO[]>('/tricount/groups'),
  getGroup: (groupId: string) => fetchApi<TricountGroupDTO>(group(groupId)),
  createGroup: (data: CreateTricountGroupDTO) => fetchApi<TricountGroupCreatedDTO>('/tricount/groups', post(data)),
  renameGroup: (groupId: string, name: string) => fetchApi<void>(group(groupId), put({ name })),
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
};
