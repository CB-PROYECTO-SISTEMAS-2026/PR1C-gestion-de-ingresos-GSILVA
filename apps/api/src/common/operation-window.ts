import { ConflictException, ForbiddenException, NotFoundException } from '@nestjs/common';
import type { Prisma } from '@prisma/client';

/**
 * Ventanas operativas (entrega final).
 *
 * Una asignación puede VERSE siempre, pero solo se OPERA dentro de su ventana:
 * - Automática: por cada jornada cubierta, desde `inicio − anticipación del rol` hasta `fin + margen del rol`.
 * - Personalizada: `active_from`/`active_until` elegidos por administración al asignar (una sola ventana continua).
 * El backend es la autoridad: los botones deshabilitados en la web son solo una ayuda.
 *
 * Todas las fechas se guardan en UTC (timestamptz) y se muestran en la zona del evento (Bolivia, UTC−4 sin horario de verano).
 */
export const OPERATION_TZ = 'America/La_Paz';

export type OperationKind = 'ACCESS_ENTRY' | 'ACCESS_EXIT' | 'WRISTBAND' | 'RECHARGE' | 'SALE' | 'REFUND';
export type WindowState = 'ACTIVE' | 'UPCOMING' | 'ENDED' | 'ALWAYS';
export type OperationWindow = { dayId: bigint | null; label: string; from: Date; until: Date };
export type RoleKey = 'SUPERVISOR_MANILLAS' | 'SUPERVISOR_ACCESOS' | 'RECARGADOR' | 'HELPER' | 'REFUND_OPERATOR';

/** Minutos de anticipación y de margen posterior por rol. Se pueden cambiar con OPS_LEAD_MINUTES_<ROL> y OPS_TAIL_MINUTES_<ROL>. */
const DEFAULT_LEAD: Record<RoleKey, number> = { SUPERVISOR_MANILLAS: 180, SUPERVISOR_ACCESOS: 60, RECARGADOR: 60, HELPER: 60, REFUND_OPERATOR: 0 };
const DEFAULT_TAIL: Record<RoleKey, number> = { SUPERVISOR_MANILLAS: 60, SUPERVISOR_ACCESOS: 60, RECARGADOR: 60, HELPER: 60, REFUND_OPERATOR: 120 };

const minutesFromEnv = (name: string, fallback: number) => {
  const raw = process.env[name];
  const value = raw === undefined || raw === '' ? NaN : Number(raw);
  return Number.isInteger(value) && value >= 0 && value <= 24 * 60 ? value : fallback;
};
export const leadMinutes = (key: RoleKey) => minutesFromEnv(`OPS_LEAD_MINUTES_${key}`, DEFAULT_LEAD[key]);
export const tailMinutes = (key: RoleKey) => minutesFromEnv(`OPS_TAIL_MINUTES_${key}`, DEFAULT_TAIL[key]);

/** Roles con ventana. Negocio y organización no la tienen: preparan antes del evento y liquidan después. */
export function roleKey(role: string, scope?: string | null): RoleKey | null {
  if (role === 'SUPERVISOR') return scope === 'ACCESOS' ? 'SUPERVISOR_ACCESOS' : 'SUPERVISOR_MANILLAS';
  if (role === 'RECARGADOR' || role === 'HELPER' || role === 'REFUND_OPERATOR') return role;
  return null;
}

export type WindowAssignment = { role: string; scope: string | null; active_from: Date | null; active_until: Date | null; event_assignment_days?: { event_day_id: bigint }[] };
export type WindowDay = { id: bigint; name: string | null; day_date: Date; start_at: Date; end_at: Date; status: string };
export const windowDaySelect = { id: true, name: true, day_date: true, start_at: true, end_at: true, status: true } as const;

const parts = (value: Date) => Object.fromEntries(new Intl.DateTimeFormat('es-BO', { timeZone: OPERATION_TZ, day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).formatToParts(value).map(p => [p.type, p.value]));
/** «12/11/2026 a las 16:00» en hora de Bolivia. */
export function formatOperationDate(value: Date) {
  const p = parts(value);
  return `${p.day}/${p.month}/${p.year} a las ${p.hour}:${p.minute}`;
}
const dayName = (day: WindowDay) => day.name || new Intl.DateTimeFormat('es-BO', { timeZone: 'UTC', weekday: 'long', day: 'numeric', month: 'long' }).format(day.day_date);

/** Ventanas de una asignación; `null` cuando el rol no tiene ventana (siempre puede trabajar). */
export function operationWindows(assignment: WindowAssignment, days: WindowDay[]): OperationWindow[] | null {
  const key = roleKey(assignment.role, assignment.scope);
  if (!key) return null;
  const lead = leadMinutes(key) * 60_000, tail = tailMinutes(key) * 60_000;
  const covered = new Set((assignment.event_assignment_days ?? []).map(d => d.event_day_id.toString()));
  const active = days.filter(d => d.status === 'ACTIVO' && (!covered.size || covered.has(d.id.toString()))).sort((a, b) => +a.start_at - +b.start_at);
  if (assignment.active_from || assignment.active_until) {
    const from = assignment.active_from ?? (active[0] ? new Date(+active[0].start_at - lead) : null);
    const until = assignment.active_until ?? (active.length ? new Date(+active[active.length - 1].end_at + tail) : null);
    return from && until && until > from ? [{ dayId: null, label: 'Horario personalizado', from, until }] : [];
  }
  return active.map(day => ({ dayId: day.id, label: dayName(day), from: new Date(+day.start_at - lead), until: new Date(+day.end_at + tail) }));
}

export type WindowStatus = { state: WindowState; current: OperationWindow | null; next: OperationWindow | null; last: OperationWindow | null; windows: OperationWindow[] };

export function windowStatus(windows: OperationWindow[] | null, now = new Date()): WindowStatus {
  if (windows === null) return { state: 'ALWAYS', current: null, next: null, last: null, windows: [] };
  const current = windows.find(w => w.from <= now && now < w.until) ?? null;
  const next = windows.filter(w => w.from > now).sort((a, b) => +a.from - +b.from)[0] ?? null;
  const last = [...windows].sort((a, b) => +b.until - +a.until)[0] ?? null;
  return { state: current ? 'ACTIVE' : next ? 'UPCOMING' : 'ENDED', current, next, last, windows };
}

/** Texto para la persona cuando todavía no puede (o ya no puede) operar. */
export function windowMessage(status: WindowStatus) {
  if (status.state === 'UPCOMING' && status.next) return `Tus operaciones se habilitarán el ${formatOperationDate(status.next.from)}.`;
  if (status.state === 'ENDED' && status.last) return `Tu horario operativo en este evento terminó el ${formatOperationDate(status.last.until)}.`;
  if (status.state === 'ENDED') return 'No tienes jornadas activas asignadas en este evento.';
  return null;
}

/** Forma serializable que consume la web (sesión, selector de evento, banners). */
export function describeWindow(status: WindowStatus) {
  return {
    state: status.state,
    message: windowMessage(status),
    currentUntil: status.current?.until ?? null,
    nextFrom: status.next?.from ?? null,
    lastUntil: status.last?.until ?? null,
    windows: status.windows.map(w => ({ dayId: w.dayId, label: w.label, from: w.from, until: w.until })),
  };
}

/* ---------- Estado del evento ---------- */

export type EventLifecycle = 'PROGRAMADO' | 'ACTIVO' | 'FINALIZADO' | 'CANCELADO';
type EventDates = { status: string; start_at: Date; end_at: Date };

/**
 * Estado efectivo: se respeta CANCELADO y un cierre anticipado (FINALIZADO); en el resto manda la fecha.
 * El job `EventLifecycleService` persiste las transiciones, pero toda regla usa esta función para no depender de él.
 */
export function effectiveEventStatus(event: EventDates, now = new Date()): EventLifecycle {
  if (event.status === 'CANCELADO') return 'CANCELADO';
  if (event.status === 'FINALIZADO' || now >= event.end_at) return 'FINALIZADO';
  if (event.status === 'ACTIVO' || now >= event.start_at) return 'ACTIVO';
  return 'PROGRAMADO';
}

const OPERATION_NOUN: Record<OperationKind, string> = {
  ACCESS_ENTRY: 'nuevos ingresos', ACCESS_EXIT: 'salidas', WRISTBAND: 'asignaciones de manillas',
  RECHARGE: 'recargas', SALE: 'ventas', REFUND: 'devoluciones',
};
/** Después del evento solo siguen las salidas (personas que aún están dentro) y las devoluciones de saldo vigente. */
const AFTER_END: OperationKind[] = ['ACCESS_EXIT', 'REFUND'];
/** Un evento cancelado conserva su historial; solo se devuelve el saldo cargado. */
const WHEN_CANCELLED: OperationKind[] = ['REFUND'];

export function assertEventAllows(kind: OperationKind, event: EventDates, now = new Date()) {
  const status = effectiveEventStatus(event, now);
  if (status === 'CANCELADO' && !WHEN_CANCELLED.includes(kind)) throw new ConflictException({ statusCode: 409, code: 'EVENTO_CANCELADO', message: `El evento fue cancelado: no se aceptan ${OPERATION_NOUN[kind]}. Las devoluciones de saldo siguen habilitadas.` });
  if (status === 'FINALIZADO' && !AFTER_END.includes(kind)) throw new ConflictException({ statusCode: 409, code: 'EVENTO_FINALIZADO', message: `El evento finalizó: ya no se aceptan ${OPERATION_NOUN[kind]}. Reportes, cierres de caja y liquidaciones siguen disponibles.` });
  return status;
}

/* ---------- Autorización operativa ---------- */

type Db = Prisma.TransactionClient | { events: Prisma.TransactionClient['events']; event_assignments: Prisma.TransactionClient['event_assignments'] };

export type OperationRequest = { userId: bigint; eventId: bigint; roles: string[]; scopes?: string[]; kind: OperationKind; deniedMessage: string; now?: Date };

/**
 * Comprueba en este orden: asignación activa del rol → estado del evento → ventana horaria.
 * Devuelve la asignación que autoriza (para auditoría). 403 sin asignación o fuera de horario; 409 si el evento no lo admite.
 */
export async function requireOperation(db: Db, input: OperationRequest) {
  const now = input.now ?? new Date();
  const event = await db.events.findUnique({ where: { id: input.eventId }, select: { id: true, status: true, start_at: true, end_at: true, event_days: { select: windowDaySelect } } });
  if (!event) throw new NotFoundException('Evento no encontrado.');
  const assignments = await db.event_assignments.findMany({
    where: { user_id: input.userId, event_id: input.eventId, role: { in: input.roles }, status: 'ACTIVA', ...(input.scopes ? { scope: { in: input.scopes } } : {}) },
    select: { id: true, role: true, scope: true, active_from: true, active_until: true, event_assignment_days: { select: { event_day_id: true } } },
  });
  if (!assignments.length) throw new ForbiddenException({ statusCode: 403, code: 'SIN_ASIGNACION', message: input.deniedMessage });
  assertEventAllows(input.kind, event, now);
  const states = assignments.map(assignment => ({ assignment, status: windowStatus(operationWindows(assignment, event.event_days), now) }));
  const open = states.find(s => s.status.state === 'ACTIVE' || s.status.state === 'ALWAYS');
  if (open) return { assignmentId: open.assignment.id, window: open.status.current };
  const upcoming = states.map(s => s.status).filter(s => s.next).sort((a, b) => +a.next!.from - +b.next!.from)[0];
  const status = upcoming ?? states.map(s => s.status).sort((a, b) => +(b.last?.until ?? 0) - +(a.last?.until ?? 0))[0];
  throw new ForbiddenException({ statusCode: 403, code: 'FUERA_DE_HORARIO', message: windowMessage(status), opensAt: status.next?.from ?? null, closedAt: status.last?.until ?? null });
}
