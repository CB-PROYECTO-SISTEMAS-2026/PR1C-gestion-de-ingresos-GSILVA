import { ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { serialize } from '../common/serialize';
import { isAdmin, requireSupervisor, scopesGranting, type SessionUser } from '../common/event-staff';
import { describeWindow, effectiveEventStatus, leadMinutes, operationWindows, requireOperation, tailMinutes, windowStatus } from '../common/operation-window';
import { recordAudit } from '../audit/audit.service';
import { hashCredentialToken, isCredentialToken } from '../credentials/credential-token';
import { auditActionFor, deny, evaluateCredential, evaluatePresence, nextPresence, type AccessAction, type CredentialContext, type Denial, type Presence } from './access-rules';

const credentialSelect = {
  id: true, event_id: true, type: true, status: true, public_code: true,
  tickets: { select: {
    id: true, event_id: true, status: true, access_mode: true, beneficiary_user_id: true, ticket_type_id: true,
    orders: { select: { status: true } },
    ticket_types: { select: { name: true, ticket_type_days: { select: { event_day_id: true } } } },
    users: { select: { id: true, first_name: true, last_name: true, document_number: true, status: true, profile_photo_asset_id: true,
      media_assets_users_profile_photo_asset_idTomedia_assets: { select: { url: true } } } },
  } },
  events: { select: { id: true, name: true, status: true, start_at: true, end_at: true } },
} satisfies Prisma.access_credentialsSelect;

type LoadedCredential = Prisma.access_credentialsGetPayload<{ select: typeof credentialSelect }>;
type Day = { id: bigint; name: string | null; day_date: Date; start_at: Date; end_at: Date; status: string };
const daySelect = { id: true, name: true, day_date: true, start_at: true, end_at: true, status: true } as const;

export type AccessOutcome =
  | { ok: true; action: AccessAction; presence: Presence; attendee: ReturnType<typeof describeAttendee> }
  | ({ ok: false; action: AccessAction; attendee?: ReturnType<typeof describeAttendee> } & Denial);

function toContext(credential: LoadedCredential): CredentialContext {
  const ticket = credential.tickets;
  return {
    eventId: credential.event_id,
    status: credential.status,
    eventStatus: effectiveEventStatus(credential.events),
    ticket: ticket && {
      eventId: ticket.event_id, status: ticket.status, orderStatus: ticket.orders.status,
      beneficiaryUserId: ticket.beneficiary_user_id, userStatus: ticket.users?.status ?? null,
      identityComplete: ticket.users ? !!ticket.users.document_number && !!ticket.users.profile_photo_asset_id : undefined,
    },
  };
}

const dayLabel = (day: Day) => day.name || day.day_date.toISOString().slice(0, 10);

/** Datos que el supervisor necesita para cotejar visualmente a la persona. Nunca incluye el token. */
function describeAttendee(credential: LoadedCredential, presence: Presence | null, lastMovement: { action: string; created_at: Date } | null, day?: Day) {
  const ticket = credential.tickets;
  const user = ticket?.users;
  return {
    credential: { id: credential.id, publicCode: credential.public_code, type: credential.type, status: credential.status },
    ticket: ticket ? { id: ticket.id, typeName: ticket.ticket_types.name, accessMode: ticket.access_mode, status: ticket.status, dayIds: ticket.ticket_types.ticket_type_days.map(d => d.event_day_id) } : null,
    user: user ? { id: user.id, firstName: user.first_name, lastName: user.last_name, documentNumber: user.document_number,
      photoUrl: user.media_assets_users_profile_photo_asset_idTomedia_assets?.url ?? null } : null,
    event: { id: credential.events.id, name: credential.events.name },
    day: day ? { id: day.id, label: dayLabel(day) } : null,
    presence,
    lastMovement: lastMovement && { action: lastMovement.action, at: lastMovement.created_at },
  };
}

/**
 * Jornada en la que la puerta registra movimientos ahora: la que contiene `now` con la anticipación y el margen del
 * supervisor de accesos. Si un horario personalizado abre antes, se usa la jornada que empieza dentro de las próximas 12 h.
 */
export function currentDoorDay<T extends { start_at: Date; end_at: Date; status: string }>(days: T[], now = new Date()) {
  const lead = leadMinutes('SUPERVISOR_ACCESOS') * 60_000, tail = tailMinutes('SUPERVISOR_ACCESOS') * 60_000;
  const active = days.filter(d => d.status === 'ACTIVO').sort((a, b) => +a.start_at - +b.start_at);
  return active.find(d => +d.start_at - lead <= +now && +now < +d.end_at + tail)
    ?? active.find(d => +d.start_at > +now && +d.start_at - +now <= 12 * 3_600_000) ?? null;
}

/** Jornada que se muestra por defecto en consultas: la que está en curso; si no, la próxima; si no, la última. */
export function pickDay<T extends { start_at: Date; end_at: Date; status: string }>(days: T[], now = new Date()) {
  const active = days.filter(d => d.status === 'ACTIVO').sort((a, b) => +a.start_at - +b.start_at);
  return active.find(d => d.start_at <= now && d.end_at > now) ?? active.find(d => d.start_at > now) ?? active[active.length - 1] ?? null;
}

@Injectable()
export class AccessControlService {
  constructor(private readonly prisma: PrismaService) {}

  /** Consulta de actividad: supervisor de accesos del evento (sin importar el horario) o administración, que solo supervisa. */
  private authorizeRead(session: SessionUser, eventId: bigint) {
    return requireSupervisor(this.prisma, session, eventId, 'ACCESOS', 'Se requiere una asignación de supervisor de entrada/salida en este evento.');
  }

  /** Registrar movimientos: solo supervisor de accesos, dentro de su ventana y con el evento admitiendo la acción. Administración no opera la puerta. */
  private async authorizeOperation(session: SessionUser, eventId: bigint, action: AccessAction) {
    const { assignmentId } = await requireOperation(this.prisma, { userId: BigInt(session.user.id), eventId, roles: ['SUPERVISOR'], scopes: scopesGranting('ACCESOS'), kind: action === 'ENTRY' ? 'ACCESS_ENTRY' : 'ACCESS_EXIT', deniedMessage: 'Se requiere una asignación de supervisor de entrada/salida en este evento.' });
    return assignmentId;
  }

  /** La puerta registra solo la jornada en curso: entrar el día 1 no habilita movimientos del día 2. */
  private async operationDay(eventId: bigint, dayId?: bigint): Promise<Day> {
    const day = currentDoorDay(await this.prisma.event_days.findMany({ where: { event_id: eventId }, select: daySelect }));
    if (!day) throw new ConflictException({ statusCode: 409, code: 'SIN_JORNADA', message: 'No hay una jornada en curso: los movimientos se registran durante cada jornada del evento.' });
    if (dayId && dayId !== day.id) throw new ConflictException({ statusCode: 409, code: 'DIA_NO_VIGENTE', message: `Solo se registran movimientos de la jornada en curso (${dayLabel(day)}).` });
    return day;
  }

  /** Jornada para consultar actividad. Sin `dayId`, la del momento, la próxima o la última. */
  private async resolveDay(tx: Prisma.TransactionClient | PrismaService, eventId: bigint, dayId?: bigint): Promise<Day> {
    const event = await tx.events.findUnique({ where: { id: eventId }, select: { id: true } });
    if (!event) throw new NotFoundException('Evento no encontrado.');
    if (dayId) {
      const day = await tx.event_days.findFirst({ where: { id: dayId, event_id: eventId }, select: daySelect });
      if (!day) throw new NotFoundException('La jornada no pertenece a este evento.');
      return day;
    }
    const day = pickDay(await tx.event_days.findMany({ where: { event_id: eventId }, select: daySelect }));
    if (!day) throw new ConflictException('El evento no tiene jornadas activas.');
    return day;
  }

  /** Eventos donde la sesión puede operar la puerta, con sus jornadas y la sugerida para hoy. */
  async operableEvents(session: SessionUser) {
    const select = { id: true, name: true, start_at: true, end_at: true, location: true, status: true, access_mode: true, primary_color: true, accent_color: true, event_days: { select: daySelect, orderBy: { start_at: 'asc' as const } } } as const;
    // Administración supervisa la actividad desde el evento, pero no tiene puestos de puerta propios.
    if (isAdmin(session)) return [];
    const assignments = await this.prisma.event_assignments.findMany({
      where: { user_id: BigInt(session.user.id), role: 'SUPERVISOR', status: 'ACTIVA', scope: { in: scopesGranting('ACCESOS') } },
      select: { role: true, scope: true, active_from: true, active_until: true, event_assignment_days: { select: { event_day_id: true } }, events: { select } }, orderBy: { start_date: 'desc' },
    });
    const events = [...new Map(assignments.map(a => [a.events.id.toString(), { ...a.events, operation: describeWindow(windowStatus(operationWindows(a, a.events.event_days))) }])).values()];
    return serialize(events.map(event => {
      const current = currentDoorDay(event.event_days);
      return { ...event, currentDayId: current?.id ?? null, suggestedDayId: current?.id ?? pickDay(event.event_days)?.id ?? null };
    }));
  }

  /** Lectura previa al movimiento: devuelve la ficha para cotejar o el motivo de rechazo. No cambia la presencia. */
  async verify(session: SessionUser, eventId: bigint, token: string, action: AccessAction, dayId?: bigint): Promise<AccessOutcome> {
    const assignmentId = await this.authorizeOperation(session, eventId, action);
    const day = await this.operationDay(eventId, dayId);
    return serialize(await this.prisma.$transaction(tx => this.process(tx, session, assignmentId, eventId, day, token, action, false)));
  }

  /** Revalida todo y registra el movimiento. El bloqueo de la fila de presencia del día serializa escaneos simultáneos. */
  async confirm(session: SessionUser, eventId: bigint, token: string, action: AccessAction, dayId?: bigint) {
    const assignmentId = await this.authorizeOperation(session, eventId, action);
    const day = await this.operationDay(eventId, dayId);
    const outcome = serialize(await this.prisma.$transaction(tx => this.process(tx, session, assignmentId, eventId, day, token, action, true), { maxWait: 10_000, timeout: 15_000 }));
    if (!outcome.ok) throw new ConflictException({ statusCode: 409, code: outcome.code, message: outcome.message, attendee: outcome.attendee });
    return outcome;
  }

  private async process(tx: Prisma.TransactionClient, session: SessionUser, assignmentId: bigint | null, eventId: bigint, day: Day, token: string, action: AccessAction, commit: boolean): Promise<AccessOutcome> {
    const found = isCredentialToken(token)
      ? await tx.access_credentials.findUnique({ where: { token_hash: hashCredentialToken(token) }, select: { id: true } })
      : null;
    // Bloquea la credencial para que una reposición concurrente no la invalide a mitad del registro.
    if (found && commit) await tx.$queryRaw`SELECT id FROM access_credentials WHERE id = ${found.id} FOR UPDATE`;
    const credential = found ? await tx.access_credentials.findUnique({ where: { id: found.id }, select: credentialSelect }) : null;

    let denial = evaluateCredential(credential && toContext(credential), eventId, action);
    if (!denial && day.status !== 'ACTIVO') denial = deny('DIA_CANCELADO');
    // El mismo QR identifica la entrada; el servidor decide qué jornadas cubre su tipo.
    if (!denial && credential?.tickets && !credential.tickets.ticket_types.ticket_type_days.some(d => d.event_day_id === day.id)) denial = deny('DIA_NO_AUTORIZADO');
    const ownEvent = !!credential && credential.event_id === eventId && (!credential.tickets || credential.tickets.event_id === eventId);
    const userId = credential?.tickets?.beneficiary_user_id ?? null;

    let presence: Presence | null = null;
    if (!denial && credential && userId) {
      presence = await this.readPresence(tx, eventId, day.id, userId, commit);
      denial = evaluatePresence(action, presence);
    } else if (ownEvent && userId) {
      presence = await this.readPresence(tx, eventId, day.id, userId, false);
    }

    const lastMovement = ownEvent && userId ? await tx.access_logs.findFirst({
      where: { event_id: eventId, event_day_id: day.id, user_id: userId, result: 'AUTHORIZED' }, orderBy: { id: 'desc' }, select: { action: true, created_at: true },
    }) : null;
    // Una credencial de otro evento no revela la identidad de su titular.
    const attendee = credential && ownEvent ? describeAttendee(credential, presence, lastMovement, day) : undefined;
    const actorUserId = BigInt(session.user.id);

    if (denial) {
      if (ownEvent && userId && credential) {
        await tx.access_logs.create({ data: { event_id: eventId, event_day_id: day.id, user_id: userId, credential_id: credential.id, supervisor_id: actorUserId, action, result: 'DENIED', reason: denial.message.slice(0, 255) } });
      }
      await recordAudit(tx, {
        eventId, actorUserId, actorAssignmentId: assignmentId, action: auditActionFor(action, denial),
        entityType: 'ACCESS_CREDENTIAL', entityId: credential?.id ?? null, result: 'DENIED', reason: denial.message,
        metadata: { code: denial.code, requestedAction: action, stage: commit ? 'CONFIRM' : 'VERIFY', eventDayId: day.id.toString(),
          ...(credential && !ownEvent ? { credentialEventId: credential.event_id.toString() } : {}) },
      });
      return { ok: false, action, attendee, ...denial };
    }

    // `evaluateCredential` garantiza credencial activa, entrada válida y titular.
    const valid = credential!;
    if (!commit) return { ok: true, action, presence: presence!, attendee: attendee! };

    const updated = nextPresence(action);
    await tx.event_day_attendance.update({ where: { event_day_id_user_id: { event_day_id: day.id, user_id: userId! } }, data: { presence_status: updated, updated_at: new Date() } });
    // Resumen heredado por evento (bloqueo de foto, compatibilidad): refleja el último movimiento.
    await tx.$executeRaw`INSERT INTO event_attendee_state (event_id, user_id, presence_status, updated_at) VALUES (${eventId}, ${userId!}, ${updated}, now()) ON CONFLICT (event_id, user_id) DO UPDATE SET presence_status = EXCLUDED.presence_status, updated_at = now()`;
    const log = await tx.access_logs.create({ data: { event_id: eventId, event_day_id: day.id, user_id: userId!, credential_id: valid.id, supervisor_id: actorUserId, action, result: 'AUTHORIZED' } });
    await recordAudit(tx, {
      eventId, actorUserId, actorAssignmentId: assignmentId, action: auditActionFor(action, null),
      entityType: 'ACCESS_LOG', entityId: log.id, result: 'SUCCESS',
      metadata: { credentialId: valid.id.toString(), ticketId: valid.tickets!.id.toString(), userId: userId!.toString(), presence: updated, eventDayId: day.id.toString() },
    });
    return { ok: true, action, presence: updated, attendee: describeAttendee(valid, updated, { action, created_at: log.created_at }, day) };
  }

  private async readPresence(tx: Prisma.TransactionClient, eventId: bigint, dayId: bigint, userId: bigint, lock: boolean): Promise<Presence> {
    if (!lock) {
      const state = await tx.event_day_attendance.findUnique({ where: { event_day_id_user_id: { event_day_id: dayId, user_id: userId } }, select: { presence_status: true } });
      return (state?.presence_status as Presence) ?? 'FUERA';
    }
    await tx.$executeRaw`INSERT INTO event_day_attendance (event_day_id, user_id, event_id) VALUES (${dayId}, ${userId}, ${eventId}) ON CONFLICT DO NOTHING`;
    const [state] = await tx.$queryRaw<{ presence_status: Presence }[]>`SELECT presence_status FROM event_day_attendance WHERE event_day_id = ${dayId} AND user_id = ${userId} FOR UPDATE`;
    return state.presence_status;
  }

  async activity(session: SessionUser, eventId: bigint, limit: number, dayId?: bigint) {
    await this.authorizeRead(session, eventId);
    const day = await this.resolveDay(this.prisma, eventId, dayId);
    const [inside, totals, logs] = await Promise.all([
      this.prisma.event_day_attendance.count({ where: { event_day_id: day.id, presence_status: 'DENTRO' } }),
      this.prisma.access_logs.groupBy({ by: ['action', 'result'], where: { event_id: eventId, event_day_id: day.id }, _count: { _all: true }, orderBy: { action: 'asc' } }),
      this.prisma.access_logs.findMany({
        where: { event_id: eventId, event_day_id: day.id }, orderBy: { id: 'desc' }, take: limit,
        select: { id: true, action: true, result: true, reason: true, created_at: true,
          users_access_logs_user_idTousers: { select: { id: true, first_name: true, last_name: true, document_number: true } },
          users_access_logs_supervisor_idTousers: { select: { id: true, first_name: true, last_name: true } },
          access_credentials: { select: { public_code: true, type: true } } },
      }),
    ]);
    const count = (action: string, result: string) => totals.find(t => t.action === action && t.result === result)?._count._all ?? 0;
    return serialize({
      day: { id: day.id, label: dayLabel(day), date: day.day_date.toISOString().slice(0, 10), status: day.status },
      summary: { inside, entries: count('ENTRY', 'AUTHORIZED'), exits: count('EXIT', 'AUTHORIZED'), denied: count('ENTRY', 'DENIED') + count('EXIT', 'DENIED') },
      logs: logs.map(log => ({ id: log.id, action: log.action, result: log.result, reason: log.reason, createdAt: log.created_at,
        attendee: { ...log.users_access_logs_user_idTousers, document_number: log.users_access_logs_user_idTousers.document_number ? `•••${log.users_access_logs_user_idTousers.document_number.slice(-3)}` : null },
        supervisor: log.users_access_logs_supervisor_idTousers, credential: log.access_credentials })),
    });
  }
}
