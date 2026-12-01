import { BadRequestException, ConflictException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { serialize } from '../common/serialize';
import { AssignBusinessDto, AssignHelperDto, AssignOrganizerDto, CreateEventDto, TicketTypeDto, UpdateEventDto, UpdateTicketTypeDto } from './event-management.dto';

@Injectable()
export class EventManagementService {
  constructor(private readonly prisma: PrismaService) {}

  async create(session: any, dto: CreateEventDto) {
    this.assertAdmin(session);
    const { start, end } = this.validateWindow(dto.startAt, dto.endAt);
    const organizationName = dto.organizationName.trim();
    if (!organizationName) throw new BadRequestException('Indica la organización responsable.');
    const event = await this.prisma.$transaction(async (tx) => {
      const organization = await tx.organizations.create({ data: { name: organizationName } });
      return tx.events.create({ data: {
        organization_id: organization.id,
        name: dto.name.trim(), description: dto.description.trim(), start_at: start, end_at: end,
        location: dto.location.trim(),
        max_capacity: dto.maxCapacity, access_mode: dto.accessMode, status: 'PROGRAMADO',
      }, include: { organizations: { select: { id: true, name: true } } } });
    });
    return serialize(event);
  }

  async detail(session: any, eventId: bigint) {
    this.assertAdmin(session);
    const event = await this.prisma.events.findUnique({ where: { id: eventId }, include: { organizations: { select: { id: true, name: true } } } });
    if (!event) throw new NotFoundException('Evento no encontrado.');
    return serialize(event);
  }

  async update(session: any, eventId: bigint, dto: UpdateEventDto) {
    this.assertAdmin(session);
    const event = await this.prisma.$transaction(async (tx) => {
      const [current] = await tx.$queryRaw<{ id: bigint; start_at: Date; end_at: Date; max_capacity: number }[]>`SELECT id, start_at, end_at, max_capacity FROM events WHERE id = ${eventId} FOR UPDATE`;
      if (!current) throw new NotFoundException('Evento no encontrado.');
      const startAt = dto.startAt ? new Date(dto.startAt) : current.start_at;
      const endAt = dto.endAt ? new Date(dto.endAt) : current.end_at;
      if (endAt <= startAt) throw new BadRequestException('La fecha de finalización debe ser posterior al inicio.');
      if (dto.maxCapacity !== undefined && dto.maxCapacity < current.max_capacity) {
        const occupied = await this.occupiedCapacity(tx, eventId);
        if (dto.maxCapacity < occupied.confirmed + occupied.reserved) throw new ConflictException('El nuevo aforo no puede ser menor que las entradas vendidas y reservas vigentes.');
      }
      return tx.events.update({ where: { id: eventId }, data: {
        ...(dto.name !== undefined && { name: dto.name.trim() }),
        ...(dto.description !== undefined && { description: dto.description.trim() }),
        ...(dto.startAt !== undefined && { start_at: startAt }),
        ...(dto.endAt !== undefined && { end_at: endAt }),
        ...(dto.location !== undefined && { location: dto.location.trim() }),
        ...(dto.maxCapacity !== undefined && { max_capacity: dto.maxCapacity }),
        ...(dto.accessMode !== undefined && { access_mode: dto.accessMode }),
      }, include: { organizations: { select: { id: true, name: true } } } });
    });
    return serialize(event);
  }

  async capacity(session: any, eventId: bigint) {
    this.assertAdmin(session);
    const event = await this.prisma.events.findUnique({ where: { id: eventId }, select: { max_capacity: true } });
    if (!event) throw new NotFoundException('Evento no encontrado.');
    const { confirmed, reserved } = await this.occupiedCapacity(this.prisma, eventId);
    return serialize({ total: event.max_capacity, confirmed, reserved, available: Math.max(0, event.max_capacity - confirmed - reserved) });
  }

  async ticketTypes(session: any, eventId: bigint) {
    this.assertAdmin(session);
    const event = await this.prisma.events.findUnique({ where: { id: eventId }, select: { id: true } });
    if (!event) throw new NotFoundException('Evento no encontrado.');
    return serialize(await this.prisma.ticket_types.findMany({ where: { event_id: eventId }, orderBy: { created_at: 'asc' } }));
  }

  async createTicketType(session: any, eventId: bigint, dto: TicketTypeDto) {
    this.assertAdmin(session);
    return serialize(await this.prisma.$transaction(async (tx) => {
      const [event] = await tx.$queryRaw<{ id: bigint; max_capacity: number }[]>`SELECT id, max_capacity FROM events WHERE id = ${eventId} FOR UPDATE`;
      if (!event) throw new NotFoundException('Evento no encontrado.');
      const sum = await tx.ticket_types.aggregate({ where: { event_id: eventId, is_active: true }, _sum: { quota: true } });
      if ((sum._sum.quota ?? 0) + dto.quota > event.max_capacity) throw new ConflictException('La suma de cupos supera el aforo máximo del evento.');
      return tx.ticket_types.create({ data: { event_id: eventId, name: dto.name.trim(), description: dto.description?.trim() || null, price: dto.price, quota: dto.quota } });
    }));
  }

  async updateTicketType(session: any, eventId: bigint, typeId: bigint, dto: UpdateTicketTypeDto) {
    this.assertAdmin(session);
    return serialize(await this.prisma.$transaction(async (tx) => {
      const [event] = await tx.$queryRaw<{ id: bigint; max_capacity: number }[]>`SELECT id, max_capacity FROM events WHERE id = ${eventId} FOR UPDATE`;
      if (!event) throw new NotFoundException('Evento no encontrado.');
      const current = await tx.ticket_types.findFirst({ where: { id: typeId, event_id: eventId, is_active: true } });
      if (!current) throw new NotFoundException('Tipo de entrada no encontrado.');
      if (dto.quota !== undefined) {
        const { confirmed, reserved } = await this.occupiedTicketType(tx, typeId);
        if (dto.quota < confirmed + reserved) throw new ConflictException('El cupo no puede ser menor que las entradas vendidas y reservas vigentes.');
        const others = await tx.ticket_types.aggregate({ where: { event_id: eventId, is_active: true, id: { not: typeId } }, _sum: { quota: true } });
        if ((others._sum.quota ?? 0) + dto.quota > event.max_capacity) throw new ConflictException('La suma de cupos supera el aforo máximo del evento.');
      }
      return tx.ticket_types.update({ where: { id: typeId }, data: {
        ...(dto.name !== undefined && { name: dto.name.trim() }),
        ...(dto.description !== undefined && { description: dto.description.trim() || null }),
        ...(dto.price !== undefined && { price: dto.price }),
        ...(dto.quota !== undefined && { quota: dto.quota }),
      } });
    }));
  }

  async organizers(session: any, eventId: bigint) {
    this.assertAdmin(session);
    const event = await this.prisma.events.findUnique({ where: { id: eventId }, select: { id: true } });
    if (!event) throw new NotFoundException('Evento no encontrado.');
    return serialize(await this.prisma.event_assignments.findMany({
      where: { event_id: eventId, role: 'ORGANIZER', status: 'ACTIVA' },
      include: { users: { select: { id: true, first_name: true, last_name: true, email: true, global_role: true } } },
      orderBy: { created_at: 'asc' },
    }));
  }

  async assignOrganizer(session: any, eventId: bigint, dto: AssignOrganizerDto) {
    this.assertAdmin(session);
    const event = await this.prisma.events.findUnique({ where: { id: eventId }, select: { id: true } });
    if (!event) throw new NotFoundException('Evento no encontrado.');
    const email = dto.email.trim().toLowerCase();
    const user = await this.prisma.users.findFirst({ where: { email: { equals: email, mode: 'insensitive' }, status: 'ACTIVE' }, select: { id: true } });
    if (!user) throw new NotFoundException('No se encontró una cuenta activa con ese correo.');
    const existing = await this.prisma.event_assignments.findFirst({ where: { user_id: user.id, event_id: eventId, role: 'ORGANIZER', status: 'ACTIVA' } });
    if (existing) return serialize(existing);
    return serialize(await this.prisma.event_assignments.create({
      data: { user_id: user.id, event_id: eventId, role: 'ORGANIZER', scope: null, status: 'ACTIVA' },
      include: { users: { select: { id: true, first_name: true, last_name: true, email: true, global_role: true } } },
    }));
  }

  async eventBusinesses(session: any, eventId: bigint) {
    this.assertAdmin(session);
    const event = await this.prisma.events.findUnique({ where: { id: eventId }, select: { id: true } });
    if (!event) throw new NotFoundException('Evento no encontrado.');
    const businesses = await this.prisma.businesses.findMany({
      include: { stores: { include: { event_stores: { where: { event_id: eventId }, select: { id: true } } } } },
      orderBy: { name: 'asc' },
    });
    const assignments = await this.prisma.event_businesses.findMany({ where: { event_id: eventId }, select: { business_id: true } });
    return serialize(businesses.map((business) => ({
      ...business,
      assigned: assignments.some((item) => item.business_id === business.id),
      stores: business.stores.map((store) => ({ ...store, assigned: store.event_stores.length > 0, event_stores: undefined })),
    })));
  }

  async assignBusiness(session: any, eventId: bigint, dto: AssignBusinessDto) {
    this.assertAdmin(session);
    const [event, business] = await Promise.all([
      this.prisma.events.findUnique({ where: { id: eventId }, select: { id: true } }),
      this.prisma.businesses.findUnique({ where: { id: BigInt(dto.businessId) }, include: { stores: { select: { id: true } } } }),
    ]);
    if (!event) throw new NotFoundException('Evento no encontrado.');
    if (!business) throw new NotFoundException('Negocio no encontrado.');
    await this.prisma.$transaction(async (tx) => {
      const relation = await tx.event_businesses.findFirst({ where: { event_id: eventId, business_id: business.id } });
      if (!relation) await tx.event_businesses.create({ data: { event_id: eventId, business_id: business.id } });
      for (const store of business.stores) {
        const storeRelation = await tx.event_stores.findFirst({ where: { event_id: eventId, store_id: store.id } });
        if (!storeRelation) await tx.event_stores.create({ data: { event_id: eventId, store_id: store.id } });
      }
    });
    return { eventId: eventId.toString(), businessId: business.id.toString(), storeCount: business.stores.length };
  }

  async helpers(session: any, eventId: bigint) {
    this.assertAdmin(session);
    const event = await this.prisma.events.findUnique({ where: { id: eventId }, select: { id: true } });
    if (!event) throw new NotFoundException('Evento no encontrado.');
    return serialize(await this.prisma.helper_assignments.findMany({ where: { event_id: eventId }, include: { users: { select: { id: true, first_name: true, last_name: true, email: true } }, stores: { select: { id: true, name: true } } }, orderBy: { start_date: 'desc' } }));
  }

  async assignHelper(session: any, eventId: bigint, dto: AssignHelperDto) {
    this.assertAdmin(session);
    const storeId = BigInt(dto.storeId);
    const [event, store] = await Promise.all([
      this.prisma.events.findUnique({ where: { id: eventId }, select: { id: true } }),
      this.prisma.event_stores.findFirst({ where: { event_id: eventId, store_id: storeId }, include: { stores: { select: { id: true, name: true } } } }),
    ]);
    if (!event) throw new NotFoundException('Evento no encontrado.');
    if (!store) throw new BadRequestException('La tienda no está asignada a este evento.');
    const user = await this.prisma.users.findFirst({ where: { email: { equals: dto.email.trim().toLowerCase(), mode: 'insensitive' }, status: 'ACTIVE' }, select: { id: true, first_name: true, last_name: true, email: true } });
    if (!user) throw new NotFoundException('No se encontró una cuenta activa con ese correo.');
    return serialize(await this.prisma.$transaction(async (tx) => {
      let assignment = await tx.event_assignments.findFirst({ where: { event_id: eventId, user_id: user.id, role: 'HELPER', status: 'ACTIVA' }, select: { id: true } });
      if (!assignment) assignment = await tx.event_assignments.create({ data: { event_id: eventId, user_id: user.id, role: 'HELPER', status: 'ACTIVA' }, select: { id: true } });
      const existing = await tx.helper_assignments.findFirst({ where: { event_id: eventId, user_id: user.id, store_id: storeId, status: 'ACTIVA' } });
      if (existing) return { ...existing, users: user, stores: store.stores };
      return tx.helper_assignments.create({ data: { event_id: eventId, user_id: user.id, store_id: storeId, status: 'ACTIVA' }, include: { users: { select: { id: true, first_name: true, last_name: true, email: true } }, stores: { select: { id: true, name: true } } } });
    }));
  }

  private async occupiedCapacity(db: any, eventId: bigint) {
    const now = new Date();
    const [confirmed, reserved] = await Promise.all([
      db.tickets.count({ where: { event_id: eventId, status: 'VALIDA', orders: { status: 'APROBADA' } } }),
      db.tickets.count({ where: { event_id: eventId, status: 'PENDIENTE', orders: { OR: [
        { status: 'PENDIENTE_APROBACION' },
        { status: 'ESPERANDO_PAGO', reservation_expires_at: { gt: now } },
      ] } } }),
    ]);
    return { confirmed, reserved };
  }

  private async occupiedTicketType(db: any, typeId: bigint) {
    const now = new Date();
    const [confirmed, reserved] = await Promise.all([
      db.tickets.count({ where: { ticket_type_id: typeId, status: 'VALIDA', orders: { status: 'APROBADA' } } }),
      db.tickets.count({ where: { ticket_type_id: typeId, status: 'PENDIENTE', orders: { OR: [
        { status: 'PENDIENTE_APROBACION' },
        { status: 'ESPERANDO_PAGO', reservation_expires_at: { gt: now } },
      ] } } }),
    ]);
    return { confirmed, reserved };
  }

  private validateWindow(startAt: string, endAt: string) {
    const start = new Date(startAt), end = new Date(endAt);
    if (!Number.isFinite(start.getTime()) || !Number.isFinite(end.getTime()) || end <= start) {
      throw new BadRequestException('La fecha de finalización debe ser posterior al inicio.');
    }
    if (start <= new Date()) throw new BadRequestException('La fecha de inicio debe estar en el futuro.');
    return { start, end };
  }

  private assertAdmin(session: any) {
    if (session?.user?.globalRole !== 'ADMIN') throw new ForbiddenException('Solo el administrador puede gestionar eventos.');
  }
}
