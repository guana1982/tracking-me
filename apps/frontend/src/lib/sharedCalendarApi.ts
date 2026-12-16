import type {
  CreateSharedCalendarDTO,
  CreateSharedCalendarMemberDTO,
  SharedCalendarCreatedDTO,
  SharedCalendarDTO,
  SharedCalendarEventDTO,
  SharedCalendarEventInputDTO,
  SharedCalendarFeedDTO,
  SharedCalendarInviteResultDTO,
  SharedCalendarMemberCreatedDTO,
  SharedCalendarNotificationsDTO,
  SharedCalendarSummaryDTO,
  UpdateSharedCalendarMemberDTO,
} from '@budget/shared';
import { fetchApi } from './api';

const id = (value: string) => encodeURIComponent(value);
const post = (body: unknown): RequestInit => ({ method: 'POST', body: JSON.stringify(body) });
const put = (body: unknown): RequestInit => ({ method: 'PUT', body: JSON.stringify(body) });
const remove: RequestInit = { method: 'DELETE' };
const calendar = (calendarId: string) => `/shared-calendars/${id(calendarId)}`;

export const sharedCalendarApi = {
  listNotifications: () => fetchApi<SharedCalendarNotificationsDTO>('/shared-calendars/notifications'),
  markNotificationsSeen: (calendarId?: string) =>
    fetchApi<void>('/shared-calendars/notifications/seen', post(calendarId ? { calendarId } : {})),

  list: () => fetchApi<SharedCalendarSummaryDTO[]>('/shared-calendars'),
  get: (calendarId: string) => fetchApi<SharedCalendarDTO>(calendar(calendarId)),
  create: (data: CreateSharedCalendarDTO) => fetchApi<SharedCalendarCreatedDTO>('/shared-calendars', post(data)),
  rename: (calendarId: string, name: string) => fetchApi<void>(calendar(calendarId), put({ name })),
  delete: (calendarId: string) => fetchApi<void>(calendar(calendarId), remove),

  addMember: (calendarId: string, data: CreateSharedCalendarMemberDTO) =>
    fetchApi<SharedCalendarMemberCreatedDTO>(`${calendar(calendarId)}/members`, post(data)),
  updateMember: (calendarId: string, memberId: string, data: UpdateSharedCalendarMemberDTO) =>
    fetchApi<void>(`${calendar(calendarId)}/members/${id(memberId)}`, put(data)),
  inviteMember: (calendarId: string, memberId: string) =>
    fetchApi<SharedCalendarInviteResultDTO>(`${calendar(calendarId)}/members/${id(memberId)}/invite`, post({})),
  removeMember: (calendarId: string, memberId: string) =>
    fetchApi<void>(`${calendar(calendarId)}/members/${id(memberId)}`, remove),

  getFeed: (calendarId: string) => fetchApi<SharedCalendarFeedDTO>(`${calendar(calendarId)}/feed`),
  resetFeed: (calendarId: string) => fetchApi<SharedCalendarFeedDTO>(`${calendar(calendarId)}/feed/reset`, post({})),

  listEvents: (calendarId: string, from: string, to: string) =>
    fetchApi<SharedCalendarEventDTO[]>(`${calendar(calendarId)}/events?from=${from}&to=${to}`),
  createEvent: (calendarId: string, data: SharedCalendarEventInputDTO) =>
    fetchApi<{ id: string }>(`${calendar(calendarId)}/events`, post(data)),
  updateEvent: (calendarId: string, eventId: string, data: SharedCalendarEventInputDTO) =>
    fetchApi<void>(`${calendar(calendarId)}/events/${id(eventId)}`, put(data)),
  deleteEvent: (calendarId: string, eventId: string) =>
    fetchApi<void>(`${calendar(calendarId)}/events/${id(eventId)}`, remove),
};
