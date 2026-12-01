import { BadRequestException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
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
    const current = await this.prisma.events.findUnique({ where: { id: eventId }, select: { id: true, start_at: true, end_at: true } });
    if (!current) throw new NotFoundException('Evento no encontrado.');
    const startAt = dto.startAt ? new Date(dto.startAt) : current.start_at;
    const endAt = dto.endAt ? new Date(dto.endAt) : current.end_at;
    if (endAt <= startAt) throw new BadRequestException('La fecha de finalización debe ser posterior al inicio.');
    const event = await this.prisma.events.update({ where: { id: eventId }, data: {
      ...(dto.name !== undefined && { name: dto.name.trim() }),
      ...(dto.description !== undefined && { description: dto.description.trim() }),
      ...(dto.startAt !== undefined && { start_at: startAt }),
      ...(dto.endAt !== undefined && { end_at: endAt }),
      ...(dto.location !== undefined && { location: dto.location.trim() }),
      ...(dto.maxCapacity !== undefined && { max_capacity: dto.maxCapacity }),
      ...(dto.accessMode !== undefined && { access_mode: dto.accessMode }),
    }, include: { organizations: { select: { id: true, name: true } } } });
    return serialize(event);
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
