import { BadRequestException, ConflictException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { serialize } from '../common/serialize';
import { recordAudit } from '../audit/audit.service';
import { defaultPointsExpiry, pointsExpiryOf } from '../wallet/wallet-spending';
import { describeWindow, effectiveEventStatus, operationWindows, windowStatus } from '../common/operation-window';
import { BusinessInput, CreateEventDto, EventDayInput, StaffInput, StaffWindowInput, TicketTypeInput, UpdateEventDayDto, UpdateEventDto } from './event-management.dto';

export const idOf = (value: string | number) => {
  if (!/^\d+$/.test(String(value)) || BigInt(value) < 1n) throw new BadRequestException('Identificador inválido.');
  return BigInt(value);
};

type Tx = Prisma.TransactionClient;
const DAY_MS = 86_400_000;
/** Día calendario boliviano (UTC−4, sin horario de verano) de un instante. */
export const boliviaDate = (value: Date) => new Date(value.getTime() - 4 * 3_600_000).toISOString().slice(0, 10);

const eventInclude = {
  organizations: { select: { id: true, name: true, contact_email: true } },
  media_assets_events_banner_asset_idTomedia_assets: { select: { id: true, url: true } },
  media_assets_events_logo_asset_idTomedia_assets: { select: { id: true, url: true } },
  media_assets_events_bank_qr_asset_idTomedia_assets: { select: { id: true, url: true } },
  ticket_types: { orderBy: { created_at: 'asc' as const }, include: { ticket_type_days: { select: { event_day_id: true } } } },
  event_days: { orderBy: { start_at: 'asc' as const } },
  event_assignments: { include: { users: { select: { id: true, first_name: true, last_name: true, email: true } }, event_assignment_days: { select: { event_day_id: true } } }, orderBy: { created_at: 'desc' as const } },
  event_businesses: { include: { businesses: true } },
  event_stores: { include: { stores: true } },
};

export type DayCapacity = { id: bigint; date: string; name: string | null; startAt: Date; endAt: Date; status: string; capacity: number; confirmed: number; reserved: number; available: number };

@Injectable()
export class EventManagementService {
  constructor(private readonly prisma: PrismaService) {}

  assertAdmin(session: any) {
    if (session?.user?.globalRole !== 'ADMIN') throw new ForbiddenException('Solo administración puede modificar eventos.');
  }

  private validateDates(start: Date, end: Date, cutoff?: Date | null) {
    if (end <= start) throw new BadRequestException('La fecha de fin debe ser posterior al inicio.');
    if (end.getTime() - start.getTime() > 45 * DAY_MS) throw new BadRequestException('Un evento no puede durar más de 45 días. Revisa las fechas de inicio y fin.');
    if (cutoff && cutoff > end) throw new BadRequestException('El límite para manilla física debe ser anterior al fin del evento.');
  }

  /** Un evento nuevo, o una fecha que se mueve, nunca puede quedar en el pasado. Se tolera un minuto de desfase de reloj. */
  private assertFuture(date: Date, label: string) {
    if (date.getTime() < Date.now() - 60_000) throw new BadRequestException(`${label} no puede estar en el pasado.`);
  }

  /** El periodo de venta de una entrada debe cerrar, como tarde, cuando termina el evento. */
  private validateSaleWindow(saleStart: string | undefined, saleEnd: string | undefined, eventEnd: Date) {
    if (saleStart && saleEnd && new Date(saleEnd) <= new Date(saleStart)) throw new BadRequestException('El fin de la venta debe ser posterior a su inicio.');
    if (saleEnd && new Date(saleEnd) > eventEnd) throw new BadRequestException('La venta de entradas no puede terminar después del fin del evento.');
    if (saleStart && new Date(saleStart) >= eventEnd) throw new BadRequestException('La venta de entradas debe empezar antes de que termine el evento.');
  }

  private coordinates(latitude?: number | null, longitude?: number | null) {
    if ((latitude == null) !== (longitude == null)) throw new BadRequestException('Indica latitud y longitud juntas.');
    if (latitude != null && (!Number.isFinite(latitude) || latitude < -90 || latitude > 90 || !Number.isFinite(longitude) || longitude! < -180 || longitude! > 180)) throw new BadRequestException('Coordenadas fuera de rango.');
  }

  private async publicAsset(tx: Tx, id: string | undefined, userId: bigint) {
    if (!id) return undefined;
    const asset = await tx.media_assets.findUnique({ where: { id: idOf(id) }, select: { id: true, public_id: true, uploaded_by: true, mime_type: true } });
    if (!asset || asset.uploaded_by !== userId || !asset.public_id.startsWith('gestion-ingresos/events/') || !['image/jpeg','image/png','image/webp'].includes(asset.mime_type)) throw new BadRequestException('Selecciona una imagen de evento subida por tu cuenta.');
    return asset.id;
  }

  /** Jornadas válidas: fechas únicas, horario coherente y aforo de día no mayor al general. */
  private normalizeDays(days: EventDayInput[], capacity: number) {
    const rows = days.map((day, index) => {
      const startAt = new Date(day.startAt), endAt = new Date(day.endAt);
      if (!(endAt > startAt)) throw new BadRequestException(`La jornada ${index + 1} termina antes de empezar.`);
      if (endAt.getTime() - startAt.getTime() > 2 * DAY_MS) throw new BadRequestException(`La jornada ${index + 1} dura más de 48 horas; divídela en días.`);
      if (day.capacity && day.capacity > capacity) throw new BadRequestException(`El aforo de la jornada ${index + 1} supera el aforo general.`);
      return { date: day.date, name: day.name?.trim() || null, startAt, endAt, capacity: day.capacity ?? null };
    }).sort((a, b) => a.startAt.getTime() - b.startAt.getTime());
    if (new Set(rows.map(r => r.date)).size !== rows.length) throw new BadRequestException('Hay dos jornadas con la misma fecha.');
    return rows;
  }

  /** Por cada día: la suma de cupos de los tipos que lo cubren no puede superar su aforo. */
  private validateQuotas(types: { name: string; quota: number; days: number[] }[], dayCaps: number[]) {
    if (!types.length) throw new BadRequestException('Agrega al menos un tipo de entrada.');
    dayCaps.forEach((cap, day) => {
      const sum = types.filter(t => t.days.includes(day)).reduce((n, t) => n + t.quota, 0);
      if (sum > cap) throw new BadRequestException(`Los cupos de las entradas del día ${day + 1} (${sum}) superan su aforo (${cap}).`);
    });
    for (const type of types) if (!type.days.length) throw new BadRequestException(`La entrada ${type.name} debe cubrir al menos un día.`);
  }

  async list(session: any, status?: string, search?: string) {
    const admin = session?.user?.globalRole === 'ADMIN';
    const userId = idOf(session.user.id);
    const where: Prisma.eventsWhereInput = {
      ...(status ? { status } : {}),
      ...(search ? { name: { contains: search, mode: 'insensitive' } } : {}),
      ...(!admin ? { OR: [
        { organizations: { organization_members: { some: { user_id: userId } } } },
        { event_assignments: { some: { user_id: userId, role: 'ORGANIZER', status: 'ACTIVA' } } },
      ] } : {}),
    };
    const rows = await this.prisma.events.findMany({ where, select: { id: true, name: true, start_at: true, end_at: true, location: true, venue_name: true, status: true, access_mode: true, max_capacity: true, primary_color: true, accent_color: true, points_expire_at: true, media_assets_events_banner_asset_idTomedia_assets: { select: { url: true } }, media_assets_events_logo_asset_idTomedia_assets: { select: { url: true } }, organizations: { select: { id: true, name: true } }, _count: { select: { event_days: true } } }, orderBy: { start_at: 'desc' } });
    // Ocupación real para las tarjetas: entradas válidas y comprobantes por revisar de cada evento.
    const ids = rows.map(row => row.id);
    const [sold, pending] = ids.length ? await Promise.all([
      this.prisma.tickets.groupBy({ by: ['event_id'], where: { event_id: { in: ids }, status: 'VALIDA', orders: { status: 'APROBADA' } }, _count: { _all: true } }),
      this.prisma.orders.groupBy({ by: ['event_id'], where: { event_id: { in: ids }, status: 'PENDIENTE_APROBACION' }, _count: { _all: true } }),
    ]) : [[], []];
    // El estado mostrado es el efectivo: un evento cuya fecha ya pasó figura como finalizado aunque el job aún no lo haya persistido.
    return serialize(rows.map(row => ({ ...row, status: effectiveEventStatus(row), sold: sold.find(x => x.event_id === row.id)?._count._all ?? 0, pendingPayments: pending.find(x => x.event_id === row.id)?._count._all ?? 0 })));
  }

  async detail(session: any, eventId: bigint) {
    const event = await this.prisma.events.findUnique({ where: { id: eventId }, include: eventInclude });
    if (!event) throw new NotFoundException('Evento no encontrado.');
    if (session.user.globalRole !== 'ADMIN') {
      const userId = idOf(session.user.id);
      const related = await this.prisma.organization_members.findFirst({ where: { organization_id: event.organization_id, user_id: userId } });
      const assigned = event.event_assignments.some(a => a.user_id === userId && a.role === 'ORGANIZER' && a.status === 'ACTIVA');
      if (!related && !assigned) throw new ForbiddenException('No tienes acceso a este evento.');
    }
    const [capacity, physicalTicketCount] = await Promise.all([
      this.capacity(eventId),
      this.prisma.tickets.count({ where: { event_id: eventId, status: 'VALIDA', access_mode: 'PHYSICAL', orders: { status: 'APROBADA' } } }),
    ]);
    const types = event.ticket_types.map(({ ticket_type_days, ...type }) => ({ ...type, day_ids: ticket_type_days.map(d => d.event_day_id) }));
    const pointsExpireAt = pointsExpiryOf(event);
    const status = effectiveEventStatus(event);
    if (session.user.globalRole !== 'ADMIN') return serialize({ id: event.id, name: event.name, description: event.description, start_at: event.start_at, end_at: event.end_at, location: event.location, status, access_mode: event.access_mode, max_capacity: event.max_capacity, organizations: { id: event.organizations.id, name: event.organizations.name }, ticket_types: types.map(type => ({ id: type.id, name: type.name, price: type.price, quota: type.quota, is_active: type.is_active, day_ids: type.day_ids })), event_days: event.event_days, capacity, points_expire_at: pointsExpireAt });
    // Cada asignación del personal lleva su horario efectivo para que administración vea cuándo opera cada persona.
    const staff = event.event_assignments.map(({ event_assignment_days, ...assignment }) => ({ ...assignment, coverage: { dayIds: event_assignment_days.map(d => d.event_day_id), custom: !!(assignment.active_from || assignment.active_until) }, operation: describeWindow(windowStatus(operationWindows({ ...assignment, event_assignment_days }, event.event_days))) }));
    return serialize({ ...event, status, stored_status: event.status, event_assignments: staff, ticket_types: types, capacity, physicalTicketCount, points_expire_at: pointsExpireAt, points_expiry_is_default: !event.points_expire_at || event.points_expire_at.getTime() === defaultPointsExpiry(event.end_at).getTime() });
  }

  /** Ocupación por jornada: entradas confirmadas y reservas vigentes de los tipos que cubren cada día. */
  async dayCapacity(eventId: bigint, tx: Tx | PrismaService = this.prisma): Promise<DayCapacity[]> {
    const now = new Date();
    const rows = await tx.$queryRaw<{ id: bigint; day_date: Date; name: string | null; start_at: Date; end_at: Date; status: string; capacity: number | null; max_capacity: number; confirmed: number; reserved: number }[]>`
      SELECT d.id, d.day_date, d.name, d.start_at, d.end_at, d.status, d.capacity, e.max_capacity,
        COUNT(t.id) FILTER (WHERE t.status = 'VALIDA' AND o.status = 'APROBADA')::int AS confirmed,
        COUNT(t.id) FILTER (WHERE t.status = 'PENDIENTE' AND (o.status = 'PENDIENTE_APROBACION' OR (o.status = 'ESPERANDO_PAGO' AND o.reservation_expires_at > ${now})))::int AS reserved
      FROM event_days d JOIN events e ON e.id = d.event_id
      LEFT JOIN ticket_type_days ttd ON ttd.event_day_id = d.id
      LEFT JOIN tickets t ON t.ticket_type_id = ttd.ticket_type_id
      LEFT JOIN orders o ON o.id = t.order_id
      WHERE d.event_id = ${eventId}
      GROUP BY d.id, e.max_capacity ORDER BY d.start_at`;
    return rows.map(row => {
      const capacity = row.capacity ?? row.max_capacity;
      return { id: row.id, date: row.day_date.toISOString().slice(0, 10), name: row.name, startAt: row.start_at, endAt: row.end_at, status: row.status, capacity, confirmed: row.confirmed, reserved: row.reserved, available: row.status === 'ACTIVO' ? Math.max(0, capacity - row.confirmed - row.reserved) : 0 };
    });
  }

  async capacity(eventId: bigint, tx: Tx | PrismaService = this.prisma) {
    const event = await tx.events.findUnique({ where: { id: eventId }, select: { max_capacity: true } });
    if (!event) throw new NotFoundException('Evento no encontrado.');
    const [confirmed, pending, days] = await Promise.all([
      tx.tickets.count({ where: { event_id: eventId, orders: { status: 'APROBADA' }, status: 'VALIDA' } }),
      tx.tickets.count({ where: { event_id: eventId, status: 'PENDIENTE', orders: { OR: [
        { status: 'PENDIENTE_APROBACION' },
        { status: 'ESPERANDO_PAGO', reservation_expires_at: { gt: new Date() } },
      ] } } }),
      this.dayCapacity(eventId, tx),
    ]);
    // Disponible = la jornada con más lugares libres (en un evento de un día, el aforo restante).
    const available = days.length ? Math.max(0, ...days.map(day => day.available)) : Math.max(0, event.max_capacity - confirmed - pending);
    return { total: event.max_capacity, confirmed, reserved: pending, available, days };
  }

  /** `allowPastDates` solo lo usan pruebas y semillas para preparar eventos ya en curso; la API nunca lo expone. */
  async create(session: any, dto: CreateEventDto, options: { allowPastDates?: boolean } = {}) {
    this.assertAdmin(session);
    this.coordinates(dto.latitude, dto.longitude);
    if (dto.staff?.some(staff => !['SUPERVISOR', 'RECARGADOR', 'REFUND_OPERATOR'].includes(staff.role))) throw new BadRequestException('El personal QPass debe tener un rol operativo.');
    if (!!dto.organizationId === !!dto.newOrganization) throw new BadRequestException('Selecciona o registra un organizador.');
    const days = dto.days?.length ? this.normalizeDays(dto.days, dto.maxCapacity) : this.normalizeDays([{ date: boliviaDate(new Date(dto.startAt)), name: 'Jornada única', startAt: dto.startAt, endAt: dto.endAt }], dto.maxCapacity);
    const start = days[0].startAt, end = days.reduce((max, d) => d.endAt > max ? d.endAt : max, days[0].endAt);
    const cutoff = dto.wristbandCutoffAt ? new Date(dto.wristbandCutoffAt) : null;
    this.validateDates(start, end, cutoff);
    if (!options.allowPastDates) this.assertFuture(start, 'La fecha de inicio del evento');
    if (dto.accessMode === 'PHYSICAL_WRISTBAND' && !cutoff) throw new BadRequestException('Indica el límite para manilla física.');
    if (dto.accessMode === 'PHYSICAL_WRISTBAND' && cutoff && !options.allowPastDates) this.assertFuture(cutoff, 'El límite para manilla física');
    const expiry = dto.pointsExpireAt ? new Date(dto.pointsExpireAt) : defaultPointsExpiry(end);
    if (expiry < end) throw new BadRequestException('El vencimiento de puntos no puede ser anterior al fin del evento.');
    if (dto.ticketTypes.length > 1 && dto.ticketTypes.some(t => !t.quota)) throw new BadRequestException('Cada tipo requiere un cupo cuando hay varios tipos.');
    const allDays = days.map((_, i) => i);
    const types = dto.ticketTypes.map(type => {
      this.validateSaleWindow(type.saleStartAt, type.saleEndAt, end);
      if (type.dayIndexes?.some(i => i >= days.length)) throw new BadRequestException(`La entrada ${type.name} cubre un día inexistente.`);
      return { ...type, quota: type.quota ?? dto.maxCapacity, days: type.dayIndexes?.length ? [...new Set(type.dayIndexes)] : allDays };
    });
    this.validateQuotas(types, days.map(d => d.capacity ?? dto.maxCapacity));
    const result = await this.prisma.$transaction(async tx => {
      const orgId = dto.newOrganization ? (await tx.organizations.create({ data: { name: dto.newOrganization.name.trim(), tax_id: dto.newOrganization.taxId, contact_email: dto.newOrganization.contactEmail, contact_phone: dto.newOrganization.contactPhone } })).id : idOf(dto.organizationId!);
      if (!dto.newOrganization && !await tx.organizations.findUnique({ where: { id: orgId } })) throw new BadRequestException('Organizador inexistente.');
      const logoAssetId = await this.publicAsset(tx, dto.logoAssetId, idOf(session.user.id));
      const bannerAssetId = await this.publicAsset(tx, dto.bannerAssetId, idOf(session.user.id));
      const event = await tx.events.create({ data: { organization_id: orgId, name: dto.name.trim(), description: dto.description, start_at: start, end_at: end, location: dto.location.trim(), venue_name: dto.venueName?.trim() || null, address: dto.address?.trim() || null, latitude: dto.latitude, longitude: dto.longitude, max_capacity: dto.maxCapacity, access_mode: dto.accessMode, wristband_cutoff_at: cutoff, primary_color: dto.primaryColor, accent_color: dto.accentColor, logo_asset_id: logoAssetId, banner_asset_id: bannerAssetId, points_expire_at: expiry, status: 'PROGRAMADO' } });
      const dayRows: { id: bigint }[] = [];
      for (const day of days) dayRows.push(await tx.event_days.create({ data: { event_id: event.id, day_date: new Date(`${day.date}T00:00:00Z`), name: day.name, start_at: day.startAt, end_at: day.endAt, capacity: day.capacity } }));
      for (const type of types) {
        const created = await tx.ticket_types.create({ data: { event_id: event.id, name: type.name.trim(), description: type.description, price: type.price, quota: type.quota, sale_start_at: type.saleStartAt ? new Date(type.saleStartAt) : null, sale_end_at: type.saleEndAt ? new Date(type.saleEndAt) : null, is_active: type.isActive ?? true } });
        await tx.ticket_type_days.createMany({ data: type.days.map(i => ({ ticket_type_id: created.id, event_day_id: dayRows[i].id })) });
      }
      await this.assignBusinesses(tx, event.id, dto.businessIds ?? []);
      for (const userId of [...new Set(dto.organizerUserIds ?? [])]) {
        await this.assignStaff(tx, event.id, { userId, role: 'ORGANIZER' } as StaffInput);
      }
      for (const staff of dto.staff ?? []) await this.assignStaff(tx, event.id, staff);
      await recordAudit(tx, { eventId: event.id, actorUserId: idOf(session.user.id), action: 'EVENTO_CREADO', entityType: 'EVENT', entityId: event.id, result: 'SUCCESS', metadata: { days: days.length, ticketTypes: types.length, pointsExpireAt: expiry.toISOString() } });
      return event;
    }, { maxWait: 10_000, timeout: 30_000 });
    return this.detail(session, result.id);
  }

  /**
   * Ajusta el vencimiento de puntos cuando cambia el fin del evento. Si estaba en el valor por defecto (fin + 30 días)
   * se desplaza con el evento; si fue elegido a mano y quedaría antes del nuevo fin, se rechaza.
   */
  private expiryForWindow(old: { end_at: Date; points_expire_at: Date | null }, newEnd: Date, requested?: Date) {
    if (requested) {
      if (requested < newEnd) throw new BadRequestException('El vencimiento de puntos no puede ser anterior al fin del evento.');
      return requested;
    }
    const current = pointsExpiryOf(old);
    if (current.getTime() === defaultPointsExpiry(old.end_at).getTime()) return defaultPointsExpiry(newEnd);
    if (current < newEnd) throw new ConflictException('El nuevo fin del evento supera el vencimiento de puntos configurado. Ajusta primero el vencimiento.');
    return current;
  }

  async update(session: any, eventId: bigint, dto: UpdateEventDto) {
    this.assertAdmin(session);
    if (dto.latitude !== undefined || dto.longitude !== undefined) {
      const oldCoordinates = await this.prisma.events.findUnique({ where: { id: eventId }, select: { latitude: true, longitude: true } });
      if (!oldCoordinates) throw new NotFoundException('Evento no encontrado.');
      this.coordinates(dto.latitude ?? (oldCoordinates.latitude === null ? null : Number(oldCoordinates.latitude)), dto.longitude ?? (oldCoordinates.longitude === null ? null : Number(oldCoordinates.longitude)));
    }
    return serialize(await this.prisma.$transaction(async tx => {
      await tx.$queryRaw`SELECT id FROM events WHERE id = ${eventId} FOR UPDATE`;
      const old = await tx.events.findUnique({ where: { id: eventId }, include: { event_days: { orderBy: { start_at: 'asc' } } } });
      if (!old) throw new NotFoundException('Evento no encontrado.');
      const datesChanged = (!!dto.startAt && new Date(dto.startAt).getTime() !== old.start_at.getTime()) || (!!dto.endAt && new Date(dto.endAt).getTime() !== old.end_at.getTime());
      if (datesChanged && old.event_days.length > 1) throw new BadRequestException('Este evento tiene varias jornadas: ajusta las fechas desde la pestaña Días.');
      const start = dto.startAt ? new Date(dto.startAt) : old.start_at, end = dto.endAt ? new Date(dto.endAt) : old.end_at;
      const cutoff = dto.wristbandCutoffAt ? new Date(dto.wristbandCutoffAt) : old.wristband_cutoff_at;
      if (datesChanged && old.start_at.getTime() > Date.now()) this.assertFuture(start, 'La nueva fecha de inicio');
      if (dto.endAt && new Date(dto.endAt).getTime() !== old.end_at.getTime()) this.assertFuture(end, 'La nueva fecha de fin');
      if (dto.wristbandCutoffAt && (!old.wristband_cutoff_at || new Date(dto.wristbandCutoffAt).getTime() !== old.wristband_cutoff_at.getTime())) this.assertFuture(cutoff!, 'El límite para manilla física');
      this.validateDates(start, end, dto.wristbandCutoffAt || datesChanged ? cutoff : null);
      const requestedExpiry = dto.pointsExpireAt ? new Date(dto.pointsExpireAt) : undefined;
      const oldExpiry = pointsExpiryOf(old);
      if (requestedExpiry && requestedExpiry.getTime() !== oldExpiry.getTime() && (old.points_expiration_processed_at || oldExpiry <= new Date())) throw new ConflictException('Los puntos de este evento ya vencieron: la fecha no puede cambiarse.');
      const expiry = this.expiryForWindow(old, end, requestedExpiry);
      if (dto.status && dto.status !== old.status) this.assertStatusChange(effectiveEventStatus(old), dto.status, start, end);
      if (dto.maxCapacity !== undefined) {
        // Las jornadas sin aforo propio heredan el nuevo aforo general; las que lo tienen no pueden superarlo.
        const usage = await this.dayCapacity(eventId, tx);
        const types = await tx.ticket_types.findMany({ where: { event_id: eventId }, select: { quota: true, ticket_type_days: { select: { event_day_id: true } } } });
        for (const day of old.event_days) {
          if (day.capacity && day.capacity > dto.maxCapacity) throw new ConflictException('Una jornada tiene un aforo propio mayor; redúcelo primero.');
          const cap = day.capacity ?? dto.maxCapacity;
          const used = usage.find(d => d.id === day.id);
          if (used && used.confirmed + used.reserved > cap) throw new ConflictException('El aforo es menor que las entradas confirmadas y reservadas de una jornada.');
          const sum = types.filter(t => t.ticket_type_days.some(d => d.event_day_id === day.id)).reduce((n, t) => n + (t.quota ?? 0), 0);
          if (sum > cap) throw new ConflictException('Reduce primero los cupos de los tipos de entrada.');
        }
      }
      if (dto.organizationId && !await tx.organizations.findUnique({ where: { id: idOf(dto.organizationId) } })) throw new BadRequestException('Organizador inexistente.');
      const logoAssetId = await this.publicAsset(tx, dto.logoAssetId, idOf(session.user.id));
      const bannerAssetId = await this.publicAsset(tx, dto.bannerAssetId, idOf(session.user.id));
      const bankQrAssetId = await this.publicAsset(tx, dto.bankQrAssetId, idOf(session.user.id));
      const updated = await tx.events.update({ where: { id: eventId }, data: { name: dto.name, description: dto.description, start_at: start, end_at: end, location: dto.location, venue_name: dto.venueName?.trim(), address: dto.address?.trim(), latitude: dto.latitude, longitude: dto.longitude, max_capacity: dto.maxCapacity, access_mode: dto.accessMode, wristband_cutoff_at: cutoff, primary_color: dto.primaryColor, accent_color: dto.accentColor, organization_id: dto.organizationId ? idOf(dto.organizationId) : undefined, logo_asset_id: logoAssetId, banner_asset_id: bannerAssetId, bank_qr_asset_id: bankQrAssetId, bank_instructions: dto.bankInstructions, status: dto.status, points_expire_at: expiry, updated_at: new Date() } });
      if (datesChanged && old.event_days.length === 1) await tx.event_days.update({ where: { id: old.event_days[0].id }, data: { start_at: start, end_at: end, day_date: new Date(`${boliviaDate(start)}T00:00:00Z`), updated_at: new Date() } });
      if (expiry.getTime() !== oldExpiry.getTime()) await recordAudit(tx, { eventId, actorUserId: idOf(session.user.id), action: 'VENCIMIENTO_PUNTOS_CAMBIADO', entityType: 'EVENT', entityId: eventId, result: 'SUCCESS', metadata: { from: oldExpiry.toISOString(), to: expiry.toISOString(), automatic: !requestedExpiry } });
      if (dto.status && dto.status !== old.status) await recordAudit(tx, { eventId, actorUserId: idOf(session.user.id), action: 'EVENTO_ESTADO', entityType: 'EVENT', entityId: eventId, result: 'SUCCESS', metadata: { from: old.status, to: dto.status } });
      return updated;
    }, { maxWait: 10_000, timeout: 25_000 }));
  }

  /**
   * Cambios manuales de estado. Por fecha el sistema ya pasa de Programado a En curso y a Finalizado; administración
   * puede cancelar (antes de terminar), cerrar antes de tiempo un evento en curso o reabrir uno cancelado que aún no terminó.
   */
  private assertStatusChange(current: string, target: string, start: Date, end: Date) {
    const byDate = effectiveEventStatus({ status: 'PROGRAMADO', start_at: start, end_at: end });
    if (target === 'CANCELADO' && current === 'FINALIZADO') throw new ConflictException('Un evento finalizado no puede cancelarse: su historial ya está cerrado.');
    if (target === 'FINALIZADO' && byDate === 'PROGRAMADO') throw new ConflictException('El evento aún no empezó: para suspenderlo usa Cancelar.');
    if ((target === 'PROGRAMADO' || target === 'ACTIVO') && target !== byDate) throw new ConflictException(byDate === 'FINALIZADO' ? 'La fecha del evento ya pasó: no puede reabrirse.' : `Por sus fechas, el evento debe quedar como ${byDate === 'ACTIVO' ? 'En curso' : 'Programado'}.`);
  }

  /** Recalcula inicio/fin del evento a partir de sus jornadas activas y desplaza el vencimiento por defecto. */
  private async syncWindow(tx: Tx, eventId: bigint) {
    const event = await tx.events.findUniqueOrThrow({ where: { id: eventId }, select: { end_at: true, points_expire_at: true, wristband_cutoff_at: true } });
    const days = await tx.event_days.findMany({ where: { event_id: eventId, status: 'ACTIVO' }, select: { start_at: true, end_at: true } });
    if (!days.length) throw new ConflictException('El evento debe conservar al menos una jornada activa.');
    const start = days.reduce((min, d) => d.start_at < min ? d.start_at : min, days[0].start_at);
    const end = days.reduce((max, d) => d.end_at > max ? d.end_at : max, days[0].end_at);
    if (event.wristband_cutoff_at && event.wristband_cutoff_at > end) throw new ConflictException('El límite de manilla quedaría después del fin del evento.');
    await tx.events.update({ where: { id: eventId }, data: { start_at: start, end_at: end, points_expire_at: this.expiryForWindow(event, end), updated_at: new Date() } });
  }

  async addDay(session: any, eventId: bigint, dto: EventDayInput) {
    this.assertAdmin(session);
    return serialize(await this.prisma.$transaction(async tx => {
      await tx.$queryRaw`SELECT id FROM events WHERE id = ${eventId} FOR UPDATE`;
      const event = await tx.events.findUnique({ where: { id: eventId }, select: { max_capacity: true, status: true } });
      if (!event) throw new NotFoundException('Evento no encontrado.');
      if (['FINALIZADO', 'CANCELADO'].includes(event.status)) throw new ConflictException('El evento está cerrado.');
      const [day] = this.normalizeDays([dto], event.max_capacity);
      this.assertFuture(day.startAt, 'Una jornada nueva');
      if (await tx.event_days.findFirst({ where: { event_id: eventId, day_date: new Date(`${day.date}T00:00:00Z`) } })) throw new ConflictException('Ya existe una jornada en esa fecha.');
      const row = await tx.event_days.create({ data: { event_id: eventId, day_date: new Date(`${day.date}T00:00:00Z`), name: day.name, start_at: day.startAt, end_at: day.endAt, capacity: day.capacity } });
      await this.syncWindow(tx, eventId);
      await recordAudit(tx, { eventId, actorUserId: idOf(session.user.id), action: 'JORNADA_CREADA', entityType: 'EVENT_DAY', entityId: row.id, result: 'SUCCESS', metadata: { date: day.date } });
      return row;
    }));
  }

  async updateDay(session: any, eventId: bigint, dayId: bigint, dto: UpdateEventDayDto) {
    this.assertAdmin(session);
    return serialize(await this.prisma.$transaction(async tx => {
      await tx.$queryRaw`SELECT id FROM events WHERE id = ${eventId} FOR UPDATE`;
      const [event, day] = await Promise.all([tx.events.findUnique({ where: { id: eventId }, select: { max_capacity: true } }), tx.event_days.findFirst({ where: { id: dayId, event_id: eventId } })]);
      if (!event || !day) throw new NotFoundException('Jornada no encontrada.');
      const usage = (await this.dayCapacity(eventId, tx)).find(d => d.id === dayId)!;
      const start = dto.startAt ? new Date(dto.startAt) : day.start_at, end = dto.endAt ? new Date(dto.endAt) : day.end_at;
      if (!(end > start)) throw new BadRequestException('La jornada termina antes de empezar.');
      const capacity = dto.capacity === undefined ? day.capacity : dto.capacity;
      if (capacity && capacity > event.max_capacity) throw new BadRequestException('El aforo del día no puede superar el aforo general.');
      if ((capacity ?? event.max_capacity) < usage.confirmed + usage.reserved) throw new ConflictException(`El aforo del día no puede ser menor que sus ${usage.confirmed + usage.reserved} entradas comprometidas.`);
      if (dto.status === 'CANCELADO' && usage.confirmed + usage.reserved > 0) throw new ConflictException('La jornada tiene entradas vendidas o reservadas; no puede cancelarse desde aquí.');
      const row = await tx.event_days.update({ where: { id: dayId }, data: { name: dto.name !== undefined ? dto.name.trim() || null : undefined, start_at: start, end_at: end, capacity, status: dto.status, updated_at: new Date() } });
      await this.syncWindow(tx, eventId);
      await recordAudit(tx, { eventId, actorUserId: idOf(session.user.id), action: 'JORNADA_ACTUALIZADA', entityType: 'EVENT_DAY', entityId: dayId, result: 'SUCCESS', metadata: { capacity, status: dto.status ?? day.status } });
      return row;
    }));
  }

  async saveType(session: any, eventId: bigint, dto: TicketTypeInput, typeId?: bigint) {
    this.assertAdmin(session);
    return serialize(await this.prisma.$transaction(async tx => {
      await tx.$queryRaw`SELECT id FROM events WHERE id = ${eventId} FOR UPDATE`;
      const event = await tx.events.findUnique({ where: { id: eventId }, include: { event_days: { where: { status: 'ACTIVO' }, select: { id: true, capacity: true } } } });
      if (event) this.validateSaleWindow(dto.saleStartAt, dto.saleEndAt, event.end_at);
      if (!event) throw new NotFoundException('Evento no encontrado.');
      const old = typeId ? await tx.ticket_types.findFirst({ where: { id: typeId, event_id: eventId }, include: { ticket_type_days: true } }) : null;
      if (typeId && !old) throw new NotFoundException('Tipo de entrada no encontrado.');
      const sold = typeId ? await tx.tickets.count({ where: { ticket_type_id: typeId, orders: { OR: [{ status: 'APROBADA' }, { status: 'PENDIENTE_APROBACION' }, { status: 'ESPERANDO_PAGO', reservation_expires_at: { gt: new Date() } }] } } }) : 0;
      const quota = dto.quota ?? old?.quota ?? event.max_capacity;
      if (quota < sold) throw new ConflictException('El cupo es menor que las entradas comprometidas.');
      const dayIds = dto.dayIds?.length ? [...new Set(dto.dayIds.map(idOf))] : old && dto.dayIds === undefined ? old.ticket_type_days.map(d => d.event_day_id) : event.event_days.map(d => d.id);
      if (dayIds.some(id => !event.event_days.some(d => d.id === id))) throw new BadRequestException('Elige jornadas activas de este evento.');
      if (old && sold > 0) {
        const before = old.ticket_type_days.map(d => d.event_day_id.toString()).sort().join(',');
        if (before !== dayIds.map(String).sort().join(',')) throw new ConflictException('Ya hay entradas vendidas de este tipo: los días que cubre no pueden cambiar.');
      }
      // Cupos por jornada: los demás tipos que cubren cada día más este no pueden superar su aforo.
      const others = await tx.ticket_types.findMany({ where: { event_id: eventId, ...(typeId ? { id: { not: typeId } } : {}) }, select: { quota: true, ticket_type_days: { select: { event_day_id: true } } } });
      for (const day of event.event_days.filter(d => dayIds.includes(d.id))) {
        const sum = others.filter(t => t.ticket_type_days.some(d => d.event_day_id === day.id)).reduce((n, t) => n + (t.quota ?? 0), 0) + quota;
        if (sum > (day.capacity ?? event.max_capacity)) throw new ConflictException('La suma de cupos de una jornada supera su aforo.');
      }
      const data = { name: dto.name.trim(), description: dto.description, price: dto.price, quota, is_active: dto.isActive ?? true, sale_start_at: dto.saleStartAt ? new Date(dto.saleStartAt) : null, sale_end_at: dto.saleEndAt ? new Date(dto.saleEndAt) : null };
      const saved = typeId ? await tx.ticket_types.update({ where: { id: typeId }, data }) : await tx.ticket_types.create({ data: { ...data, event_id: eventId } });
      await tx.ticket_type_days.deleteMany({ where: { ticket_type_id: saved.id, event_day_id: { notIn: dayIds } } });
      await tx.ticket_type_days.createMany({ data: dayIds.map(id => ({ ticket_type_id: saved.id, event_day_id: id })), skipDuplicates: true });
      return { ...saved, day_ids: dayIds };
    }, { maxWait: 10_000, timeout: 25_000 }));
  }

  async disableType(session: any, eventId: bigint, typeId: bigint) {
    this.assertAdmin(session);
    const result = await this.prisma.ticket_types.updateMany({ where: { id: typeId, event_id: eventId }, data: { is_active: false } });
    if (!result.count) throw new NotFoundException('Tipo de entrada no encontrado.');
    return { message: 'Tipo de entrada desactivado.' };
  }

  private async assignStaff(tx: Tx, eventId: bigint, dto: StaffInput) {
    if (dto.role === 'HELPER') throw new ForbiddenException('Los ayudantes son administrados por su negocio.');
    const userId = idOf(dto.userId);
    if (!await tx.users.findFirst({ where: { id: userId, status: 'ACTIVE' } })) throw new BadRequestException('La cuenta de personal debe existir y estar activa.');
    if (['SUPERVISOR', 'RECARGADOR', 'REFUND_OPERATOR'].includes(dto.role)) {
      // El rol operativo lo da haber sido invitado como personal QPass; una asignación anterior ya finalizada también cuenta.
      const known = await tx.event_assignments.findFirst({ where: { user_id: userId, role: dto.role, scope: dto.role === 'SUPERVISOR' ? dto.scope : null }, select: { id: true } });
      if (!known) throw new BadRequestException('La cuenta no tiene ese rol operativo. Invítala como personal QPass.');
    }
    if (dto.role === 'SUPERVISOR' && !dto.scope) throw new BadRequestException('Selecciona Accesos o Manillas.');
    if (dto.role !== 'SUPERVISOR' && dto.scope) throw new BadRequestException('Esta especialidad no aplica al rol.');
    if (dto.businessId || dto.storeId) throw new BadRequestException('Negocios y tiendas se gestionan desde su propio módulo.');
    if (dto.role === 'ORGANIZER') {
      const event = await tx.events.findUniqueOrThrow({ where: { id: eventId }, select: { organization_id: true } });
      await tx.organization_members.upsert({ where: { organization_id_user_id: { organization_id: event.organization_id, user_id: userId } }, create: { organization_id: event.organization_id, user_id: userId }, update: {} });
    }
    const existing = await tx.event_assignments.findFirst({ where: { event_id: eventId, user_id: userId, role: dto.role, scope: dto.scope ?? null, status: 'ACTIVA' } });
    const row = existing ?? await tx.event_assignments.create({ data: { event_id: eventId, user_id: userId, role: dto.role, scope: dto.scope } });
    if (dto.role !== 'ORGANIZER' && (dto.activeFrom !== undefined || dto.activeUntil !== undefined || dto.dayIds !== undefined)) await this.applyWindow(tx, eventId, row.id, dto);
    return row;
  }

  /**
   * Horario de una asignación: días cubiertos (vacío = todo el evento) y ventana personalizada opcional.
   * La ventana personalizada no puede empezar más de 24 h antes del evento ni terminar después del vencimiento de puntos
   * (las devoluciones pueden atenderse después del evento mientras el saldo siga vigente).
   */
  private async applyWindow(tx: Tx, eventId: bigint, assignmentId: bigint, dto: StaffWindowInput) {
    const event = await tx.events.findUniqueOrThrow({ where: { id: eventId }, select: { start_at: true, end_at: true, points_expire_at: true, event_days: { where: { status: 'ACTIVO' }, select: { id: true } } } });
    const current = await tx.event_assignments.findUniqueOrThrow({ where: { id: assignmentId }, select: { active_from: true, active_until: true } });
    const from = dto.activeFrom === undefined ? current.active_from : dto.activeFrom ? new Date(dto.activeFrom) : null;
    const until = dto.activeUntil === undefined ? current.active_until : dto.activeUntil ? new Date(dto.activeUntil) : null;
    if (from && until && until <= from) throw new BadRequestException('El fin del horario debe ser posterior al inicio.');
    if (from && from.getTime() < event.start_at.getTime() - DAY_MS) throw new BadRequestException('El horario no puede empezar más de 24 horas antes del evento.');
    if (until && until > pointsExpiryOf(event)) throw new BadRequestException('El horario no puede terminar después del vencimiento de los puntos del evento.');
    if (until && until <= event.start_at) throw new BadRequestException('El horario debe terminar después del inicio del evento.');
    const dayIds = dto.dayIds === undefined ? undefined : [...new Set(dto.dayIds.map(idOf))];
    if (dayIds?.some(id => !event.event_days.some(d => d.id === id))) throw new BadRequestException('Elige jornadas activas de este evento.');
    await tx.event_assignments.update({ where: { id: assignmentId }, data: { active_from: from, active_until: until } });
    if (dayIds) {
      await tx.event_assignment_days.deleteMany({ where: { assignment_id: assignmentId, event_day_id: { notIn: dayIds } } });
      if (dayIds.length) await tx.event_assignment_days.createMany({ data: dayIds.map(id => ({ assignment_id: assignmentId, event_day_id: id })), skipDuplicates: true });
    }
  }

  /** Cambia el horario de una asignación existente (personal QPass o ayudante) con auditoría. */
  async updateStaffWindow(session: any, eventId: bigint, assignmentId: bigint, dto: StaffWindowInput) {
    this.assertAdmin(session);
    return serialize(await this.prisma.$transaction(async tx => {
      const assignment = await tx.event_assignments.findFirst({ where: { id: assignmentId, event_id: eventId, status: 'ACTIVA', role: { in: ['SUPERVISOR', 'RECARGADOR', 'REFUND_OPERATOR', 'HELPER'] } }, select: { id: true, user_id: true, role: true, active_from: true, active_until: true } });
      if (!assignment) throw new NotFoundException('Asignación operativa activa no encontrada.');
      await this.applyWindow(tx, eventId, assignmentId, dto);
      const updated = await tx.event_assignments.findUniqueOrThrow({ where: { id: assignmentId }, select: { id: true, active_from: true, active_until: true, event_assignment_days: { select: { event_day_id: true } } } });
      await recordAudit(tx, { eventId, actorUserId: idOf(session.user.id), action: 'HORARIO_PERSONAL_ACTUALIZADO', entityType: 'EVENT_ASSIGNMENT', entityId: assignmentId, result: 'SUCCESS', metadata: { userId: assignment.user_id.toString(), role: assignment.role, from: { activeFrom: assignment.active_from?.toISOString() ?? null, activeUntil: assignment.active_until?.toISOString() ?? null }, to: { activeFrom: updated.active_from?.toISOString() ?? null, activeUntil: updated.active_until?.toISOString() ?? null, dayIds: updated.event_assignment_days.map(d => d.event_day_id.toString()) } } });
      return updated;
    }, { maxWait: 10_000, timeout: 25_000 }));
  }

  async addStaff(session: any, eventId: bigint, dto: StaffInput) {
    this.assertAdmin(session);
    if (!['SUPERVISOR', 'RECARGADOR', 'REFUND_OPERATOR'].includes(dto.role)) throw new ForbiddenException('Este panel solo asigna personal operativo QPass.');
    const known = await this.prisma.event_assignments.findFirst({ where: { user_id: idOf(dto.userId), role: dto.role, scope: dto.role === 'SUPERVISOR' ? dto.scope : null }, select: { id: true } });
    if (!known) throw new BadRequestException('La cuenta no tiene ese rol operativo. Invítala como personal QPass.');
    if (!await this.prisma.events.findUnique({ where: { id: eventId } })) throw new NotFoundException('Evento no encontrado.');
    return serialize(await this.prisma.$transaction(async tx => {
      const row = await this.assignStaff(tx, eventId, dto);
      await recordAudit(tx, { eventId, actorUserId: idOf(session.user.id), action: 'PERSONAL_ASIGNADO', entityType: 'EVENT_ASSIGNMENT', entityId: row.id, result: 'SUCCESS', metadata: { userId: dto.userId, role: dto.role, scope: dto.scope ?? null, activeFrom: dto.activeFrom ?? null, activeUntil: dto.activeUntil ?? null, dayIds: dto.dayIds ?? [] } });
      return row;
    }, { maxWait: 10_000, timeout: 25_000 }));
  }

  async endStaff(session: any, eventId: bigint, assignmentId: bigint) {
    this.assertAdmin(session);
    return this.prisma.$transaction(async tx => {
      await tx.$queryRaw`SELECT id FROM event_assignments WHERE id = ${assignmentId} FOR UPDATE`;
      const assignment = await tx.event_assignments.findFirst({ where: { id: assignmentId, event_id: eventId, status: 'ACTIVA' } });
      if (!assignment) throw new NotFoundException('Asignación activa no encontrada.');
      if (!['SUPERVISOR', 'RECARGADOR', 'REFUND_OPERATOR', 'BUSINESS_USER'].includes(assignment.role)) throw new ForbiddenException('Esta asignación se administra en otro módulo.');
      await tx.event_assignments.update({ where: { id: assignmentId }, data: { status: 'FINALIZADA', end_date: new Date(), can_pay_settlements: false } });
      await recordAudit(tx, { eventId, actorUserId: idOf(session.user.id), action: 'PERSONAL_FINALIZADO', entityType: 'EVENT_ASSIGNMENT', entityId: assignmentId, result: 'SUCCESS', metadata: { userId: assignment.user_id.toString(), role: assignment.role } });
      return { message: 'Asignación finalizada; su historial permanece.' };
    }, { maxWait: 10_000, timeout: 25_000 });
  }

  private async assignBusinesses(tx: Tx, eventId: bigint, businessIds: string[]) {
    const selectedBusinesses = [...new Set(businessIds.map(idOf))];
    if (!selectedBusinesses.length) return;
    const businesses = await tx.businesses.findMany({ where: { id: { in: selectedBusinesses } }, select: { id: true } });
    if (businesses.length !== selectedBusinesses.length) throw new BadRequestException('Negocio inexistente.');
    await tx.event_businesses.createMany({ data: selectedBusinesses.map(businessId => ({ event_id: eventId, business_id: businessId })), skipDuplicates: true });
    const members = await tx.business_memberships.findMany({ where: { business_id: { in: selectedBusinesses }, role: 'BUSINESS_USER', users: { status: 'ACTIVE' } }, select: { user_id: true } });
    const userIds = [...new Set(members.map(member => member.user_id))];
    const existing = await tx.event_assignments.findMany({ where: { event_id: eventId, user_id: { in: userIds }, role: 'BUSINESS_USER', status: 'ACTIVA' }, select: { user_id: true } });
    const active = new Set(existing.map(row => row.user_id.toString()));
    const missing = userIds.filter(id => !active.has(id.toString()));
    if (missing.length) await tx.event_assignments.createMany({ data: missing.map(userId => ({ event_id: eventId, user_id: userId, role: 'BUSINESS_USER' })) });
  }

  async addBusiness(session: any, eventId: bigint, dto: BusinessInput) {
    this.assertAdmin(session);
    if (!await this.prisma.events.findUnique({ where: { id: eventId } })) throw new NotFoundException('Evento no encontrado.');
    await this.prisma.$transaction(async tx => {
      await this.assignBusinesses(tx, eventId, [dto.businessId]);
      await recordAudit(tx, { eventId, actorUserId: idOf(session.user.id), action: 'NEGOCIO_ASOCIADO', entityType: 'BUSINESS', entityId: idOf(dto.businessId), result: 'SUCCESS' });
    }, { maxWait: 10_000, timeout: 15_000 });
    return this.detail(session, eventId);
  }

  async createBusiness(session: any, name: string) {
    this.assertAdmin(session);
    const clean = name.trim();
    if (clean.length < 2) throw new BadRequestException('El nombre del negocio es muy corto.');
    if (await this.prisma.businesses.findFirst({ where: { name: { equals: clean, mode: 'insensitive' } }, select: { id: true } })) throw new ConflictException('Ya existe un negocio con ese nombre.');
    return serialize(await this.prisma.businesses.create({ data: { name: clean }, select: { id: true, name: true } }));
  }

  /** Negocios del evento con representantes y tiendas; administración consulta, pero no gestiona tiendas ni ayudantes. */
  async eventBusinesses(session: any, eventId: bigint) {
    this.assertAdmin(session);
    return serialize(await this.prisma.event_businesses.findMany({ where: { event_id: eventId }, select: { businesses: { select: { id: true, name: true, business_memberships: { where: { role: 'BUSINESS_USER' }, select: { users: { select: { id: true, first_name: true, last_name: true, email: true } } } }, stores: { where: { event_stores: { some: { event_id: eventId } } }, select: { id: true, name: true, event_stores: { where: { event_id: eventId }, select: { is_active: true } } } } } } } }));
  }

  async catalogs(session: any) {
    this.assertAdmin(session);
    const [organizations, businesses, users] = await Promise.all([
      this.prisma.organizations.findMany({ select: { id: true, name: true }, orderBy: { name: 'asc' } }),
      this.prisma.businesses.findMany({ include: { stores: { select: { id: true, name: true } } }, orderBy: { name: 'asc' } }),
      this.prisma.users.findMany({ where: { status: 'ACTIVE', global_role: 'USER' }, select: { id: true, first_name: true, last_name: true, email: true, document_number: true, organization_members: { select: { organization_id: true } }, event_assignments: { where: { role: 'ORGANIZER' }, select: { id: true }, take: 1 } }, orderBy: { first_name: 'asc' }, take: 500 }),
    ]);
    // Para el selector de representante: quién ya pertenece a un organizador o ya fue organizador de algún evento.
    return serialize({ organizations, businesses, users: users.map(({ organization_members, event_assignments, ...u }) => ({ ...u, organizationIds: organization_members.map(m => m.organization_id), isOrganizer: organization_members.length > 0 || event_assignments.length > 0 })) });
  }

  async staffCandidates(session: any, eventId: bigint, query?: string, role?: string, availability?: string) {
    this.assertAdmin(session);
    if (!await this.prisma.events.findUnique({ where: { id: eventId }, select: { id: true } })) throw new NotFoundException('Evento no encontrado.');
    if (role && !['SUPERVISOR_ACCESOS', 'SUPERVISOR_MANILLAS', 'RECARGADOR', 'REFUND_OPERATOR'].includes(role)) throw new BadRequestException('Filtro de rol inválido.');
    if (availability && !['available', 'assigned'].includes(availability)) throw new BadRequestException('Filtro de disponibilidad inválido.');
    const q = query?.trim();
    if (q && q.length < 2) throw new BadRequestException('Escribe al menos 2 caracteres.');
    const words = q?.split(/\s+/) ?? [];
    const users = await this.prisma.users.findMany({ where: { status: 'ACTIVE', event_assignments: { some: { role: { in: ['SUPERVISOR', 'RECARGADOR', 'REFUND_OPERATOR'] } } }, ...(q ? { OR: [{ first_name: { contains: q, mode: 'insensitive' } }, { last_name: { contains: q, mode: 'insensitive' } }, { email: { contains: q, mode: 'insensitive' } }, { document_number: { contains: q, mode: 'insensitive' } }, ...(words.length > 1 ? [{ AND: [{ first_name: { contains: words[0], mode: 'insensitive' as const } }, { last_name: { contains: words.slice(1).join(' '), mode: 'insensitive' as const } }] }] : [])] } : {}) }, select: { id: true, first_name: true, last_name: true, email: true, document_number: true, media_assets_users_profile_photo_asset_idTomedia_assets: { select: { url: true } }, event_assignments: { where: { role: { in: ['SUPERVISOR', 'RECARGADOR', 'REFUND_OPERATOR'] } }, select: { event_id: true, role: true, scope: true, status: true } } }, orderBy: { first_name: 'asc' }, take: 50 });
    return serialize(users.flatMap(user => {
      const roles = new Map(user.event_assignments.map(a => [`${a.role}:${a.scope || ''}`, a]));
      return [...roles.values()].map(a => ({ id: user.id, first_name: user.first_name, last_name: user.last_name, email: user.email, document_number: user.document_number ? `•••${user.document_number.slice(-3)}` : null, photo_url: user.media_assets_users_profile_photo_asset_idTomedia_assets?.url, role: a.role, scope: a.scope, assigned: user.event_assignments.some(x => x.event_id === eventId && x.role === a.role && x.scope === a.scope && x.status === 'ACTIVA') })).filter(item => (!role || (role.startsWith('SUPERVISOR_') ? item.role === 'SUPERVISOR' && [role.replace('SUPERVISOR_', ''), 'AMBOS'].includes(item.scope || '') : item.role === role)) && (!availability || (availability === 'assigned') === item.assigned));
    }));
  }
}
