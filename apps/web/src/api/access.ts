import { keepPreviousData, useInfiniteQuery, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api, ApiError } from './client';

export type AccessAction = 'ENTRY' | 'EXIT';
export type Presence = 'FUERA' | 'DENTRO';

export type AccessDay = { id: string; name: string | null; day_date: string; start_at: string; end_at: string; status: string };
export type AccessEvent = { id: string; name: string; start_at: string; end_at: string; location?: string; status: string; access_mode: string; event_days?: AccessDay[]; suggestedDayId?: string | null; currentDayId?: string | null };

export type AttendeeCard = {
  credential: { id: string; publicCode: string; type: 'PHYSICAL' | 'VIRTUAL'; status: string };
  ticket: { id: string; typeName: string; accessMode: string | null; status: string } | null;
  user: { id: string; firstName: string; lastName: string; documentNumber: string | null; photoUrl: string | null } | null;
  event: { id: string; name: string };
  presence: Presence | null;
  lastMovement: { action: AccessAction; at: string } | null;
};

export type AccessOutcome =
  | { ok: true; action: AccessAction; presence: Presence; attendee: AttendeeCard }
  | { ok: false; action: AccessAction; code: string; message: string; attendee?: AttendeeCard };

export type AccessLog = {
  id: string; action: AccessAction; result: 'AUTHORIZED' | 'DENIED'; reason: string | null; createdAt: string;
  attendee: { id: string; first_name: string; last_name: string; document_number: string | null };
  supervisor: { id: string; first_name: string; last_name: string };
  credential: { public_code: string; type: string } | null;
};
export type AccessActivity = { day?: { id: string; label: string; date: string; status: string }; summary: { inside: number; entries: number; exits: number; denied: number }; logs: AccessLog[] };

export type AuditItem = {
  id: string; action_type: string; entity_type: string; entity_id: string | null; result: string; reason: string | null;
  metadata: Record<string, unknown> | null; created_at: string;
  users: { id: string; first_name: string; last_name: string };
  event_assignments: { role: string; scope: string | null } | null;
};
export type AuditPage = { items: AuditItem[]; nextCursor: string | null; actions: { action: string; count: number }[] };

export const accessActionLabel: Record<AccessAction, string> = { ENTRY: 'Entrada', EXIT: 'Salida' };
export const clockTime = (value: string) => new Date(value).toLocaleTimeString('es-BO', { hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23', timeZone: 'America/La_Paz' });

export const accessKeys = {
  events: ['access', 'events'] as const,
  activity: (eventId: string, dayId = '') => ['access', 'activity', eventId, dayId] as const,
  audit: (eventId: string, action: string) => ['audit', eventId, action] as const,
};

export const useAccessEvents = () => useQuery({ queryKey: accessKeys.events, queryFn: () => api<AccessEvent[]>('/access/events') });

export const useAccessActivity = (eventId?: string, dayId?: string) => useQuery({
  queryKey: accessKeys.activity(eventId ?? '', dayId),
  queryFn: () => api<AccessActivity>(`/access/events/${eventId}/activity?limit=25${dayId ? `&dayId=${dayId}` : ''}`),
  enabled: !!eventId,
  refetchInterval: 15_000,
});

const scanBody = (token: string, action: AccessAction, eventDayId?: string) => ({ method: 'POST', body: JSON.stringify({ token, action, ...(eventDayId ? { eventDayId } : {}) }) });

export const useVerifyAccess = (eventId?: string, dayId?: string) => useMutation({
  mutationFn: ({ token, action }: { token: string; action: AccessAction }) => api<AccessOutcome>(`/access/events/${eventId}/verify`, scanBody(token, action, dayId)),
});

/** Un rechazo de negocio (409) vuelve como resultado, no como error de red, para mostrarlo en la ficha. */
export function useConfirmAccess(eventId?: string, dayId?: string) {
  const client = useQueryClient();
  return useMutation({
    mutationFn: async ({ token, action }: { token: string; action: AccessAction }): Promise<AccessOutcome> => {
      try {
        return await api<AccessOutcome>(`/access/events/${eventId}/movements`, scanBody(token, action, dayId));
      } catch (error) {
        const details = error instanceof ApiError ? error.details as { code?: string; attendee?: AttendeeCard } | undefined : undefined;
        if (error instanceof ApiError && error.status === 409 && details?.code) return { ok: false, action, code: details.code, message: error.message, attendee: details.attendee };
        throw error;
      }
    },
    onSettled: () => client.invalidateQueries({ queryKey: ['access', 'activity', eventId ?? ''] }),
  });
}

export function useEventAudit(eventId: string, action: string) {
  return useInfiniteQuery({
    queryKey: accessKeys.audit(eventId, action),
    queryFn: ({ pageParam }) => {
      const params = new URLSearchParams({ limit: '50' });
      if (action) params.set('action', action);
      if (pageParam) params.set('before', pageParam);
      return api<AuditPage>(`/management/events/${eventId}/audit?${params}`);
    },
    initialPageParam: '',
    getNextPageParam: (page) => page.nextCursor ?? undefined,
    placeholderData: keepPreviousData,
  });
}
