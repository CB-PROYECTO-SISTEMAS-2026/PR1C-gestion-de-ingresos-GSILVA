import { BadRequestException, ConflictException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { serialize } from '../common/serialize';
import { CreateEventDto, UpdateEventDto } from './event-management.dto';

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
