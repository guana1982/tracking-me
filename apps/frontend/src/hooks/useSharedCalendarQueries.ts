import { useEffect } from 'react';
import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type {
  CreateSharedCalendarDTO,
  CreateSharedCalendarMemberDTO,
  SharedCalendarEventInputDTO,
  UpdateSharedCalendarMemberDTO,
} from '@budget/shared';
import { sharedCalendarApi } from '../lib/sharedCalendarApi';

export const sharedCalendarKeys = {
  all: ['shared-calendars'] as const,
  list: ['shared-calendars', 'list'] as const,
  calendar: (calendarId: string) => ['shared-calendars', 'calendar', calendarId] as const,
  events: (calendarId: string, from: string, to: string) =>
    ['shared-calendars', 'events', calendarId, from, to] as const,
  notifications: ['shared-calendars', 'notifications'] as const,
  feed: (calendarId: string) => ['shared-calendars', 'feed', calendarId] as const,
};

export function useSharedCalendars() {
  return useQuery({ queryKey: sharedCalendarKeys.list, queryFn: sharedCalendarApi.list });
}

/** Each load marks the calendar as read on the server, so the bell is refreshed after it */
export function useSharedCalendar(calendarId: string | undefined) {
  const queryClient = useQueryClient();
  const query = useQuery({
    queryKey: sharedCalendarKeys.calendar(calendarId ?? ''),
    queryFn: () => sharedCalendarApi.get(calendarId!),
    enabled: Boolean(calendarId),
    refetchInterval: 60_000,
    retry: false,
  });
  useEffect(() => {
    if (query.dataUpdatedAt) queryClient.invalidateQueries({ queryKey: sharedCalendarKeys.notifications });
  }, [query.dataUpdatedAt, queryClient]);
  return query;
}

/** Polls while open so events the others add show up without a reload */
export function useSharedCalendarEvents(calendarId: string | undefined, from: string, to: string) {
  return useQuery({
    queryKey: sharedCalendarKeys.events(calendarId ?? '', from, to),
    queryFn: () => sharedCalendarApi.listEvents(calendarId!, from, to),
    enabled: Boolean(calendarId),
    placeholderData: keepPreviousData,
    refetchInterval: 30_000,
  });
}

export function useSharedCalendarNotifications() {
  return useQuery({
    queryKey: sharedCalendarKeys.notifications,
    queryFn: sharedCalendarApi.listNotifications,
    refetchInterval: 60_000,
    refetchOnWindowFocus: true,
  });
}

export function useMarkSharedCalendarNotificationsSeen() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (calendarId?: string) => sharedCalendarApi.markNotificationsSeen(calendarId),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: sharedCalendarKeys.notifications }),
  });
}

function useInvalidate() {
  const queryClient = useQueryClient();
  return () => queryClient.invalidateQueries({ queryKey: sharedCalendarKeys.all });
}

export function useCreateSharedCalendar() {
  const invalidate = useInvalidate();
  return useMutation({
    mutationFn: (data: CreateSharedCalendarDTO) => sharedCalendarApi.create(data),
    onSuccess: invalidate,
  });
}

export function useRenameSharedCalendar(calendarId: string) {
  const invalidate = useInvalidate();
  return useMutation({
    mutationFn: (name: string) => sharedCalendarApi.rename(calendarId, name),
    onSuccess: invalidate,
  });
}

export function useDeleteSharedCalendar() {
  const invalidate = useInvalidate();
  return useMutation({
    mutationFn: (calendarId: string) => sharedCalendarApi.delete(calendarId),
    onSuccess: invalidate,
  });
}

export function useAddSharedCalendarMember(calendarId: string) {
  const invalidate = useInvalidate();
  return useMutation({
    mutationFn: (data: CreateSharedCalendarMemberDTO) => sharedCalendarApi.addMember(calendarId, data),
    onSuccess: invalidate,
  });
}

export function useUpdateSharedCalendarMember(calendarId: string) {
  const invalidate = useInvalidate();
  return useMutation({
    mutationFn: ({ memberId, data }: { memberId: string; data: UpdateSharedCalendarMemberDTO }) =>
      sharedCalendarApi.updateMember(calendarId, memberId, data),
    onSuccess: invalidate,
  });
}

export function useInviteSharedCalendarMember(calendarId: string) {
  return useMutation({
    mutationFn: (memberId: string) => sharedCalendarApi.inviteMember(calendarId, memberId),
  });
}

export function useRemoveSharedCalendarMember(calendarId: string) {
  const invalidate = useInvalidate();
  return useMutation({
    mutationFn: (memberId: string) => sharedCalendarApi.removeMember(calendarId, memberId),
    onSuccess: invalidate,
  });
}

export function useSaveSharedCalendarEvent(calendarId: string) {
  const invalidate = useInvalidate();
  return useMutation({
    mutationFn: async ({ eventId, data }: { eventId?: string; data: SharedCalendarEventInputDTO }) => {
      if (eventId) await sharedCalendarApi.updateEvent(calendarId, eventId, data);
      else await sharedCalendarApi.createEvent(calendarId, data);
    },
    onSuccess: invalidate,
  });
}

export function useDeleteSharedCalendarEvent(calendarId: string) {
  const invalidate = useInvalidate();
  return useMutation({
    mutationFn: (eventId: string) => sharedCalendarApi.deleteEvent(calendarId, eventId),
    onSuccess: invalidate,
  });
}

/** My subscription link; only fetched when the sheet opens (it creates the link the first time) */
export function useSharedCalendarFeed(calendarId: string, enabled: boolean) {
  return useQuery({
    queryKey: sharedCalendarKeys.feed(calendarId),
    queryFn: () => sharedCalendarApi.getFeed(calendarId),
    enabled,
    staleTime: Infinity,
  });
}

export function useResetSharedCalendarFeed(calendarId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: () => sharedCalendarApi.resetFeed(calendarId),
    onSuccess: (feed) => queryClient.setQueryData(sharedCalendarKeys.feed(calendarId), feed),
  });
}
