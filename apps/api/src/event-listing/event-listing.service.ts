import { ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { serialize } from '../common/serialize';

@Injectable()
export class EventListingService {
  constructor(private readonly prisma: PrismaService) {}

  async list(session: any, search?: string, status?: string) {
    this.assertAdmin(session);
    const normalizedStatus = status?.trim().toUpperCase();
    return serialize(await this.prisma.events.findMany({
      where: {
        ...(normalizedStatus && normalizedStatus !== 'TODOS' ? { status: normalizedStatus } : {}),
        ...(search?.trim() ? { OR: [
          { name: { contains: search.trim(), mode: 'insensitive' } },
          { location: { contains: search.trim(), mode: 'insensitive' } },
          { organizations: { name: { contains: search.trim(), mode: 'insensitive' } } },
        ] } : {}),
      },
      select: { id: true, name: true, description: true, start_at: true, end_at: true, location: true, max_capacity: true, access_mode: true, status: true, organizations: { select: { id: true, name: true } } },
      orderBy: { start_at: 'asc' },
    }));
  }

  async detail(session: any, eventId: bigint) {
    this.assertAdmin(session);
    const event = await this.prisma.events.findUnique({
      where: { id: eventId },
      select: { id: true, name: true, description: true, start_at: true, end_at: true, location: true, max_capacity: true, access_mode: true, status: true, organizations: { select: { id: true, name: true } } },
    });
    if (!event) throw new NotFoundException('Evento no encontrado.');
    return serialize(event);
  }

  private assertAdmin(session: any) {
    if (session?.user?.globalRole !== 'ADMIN') throw new ForbiddenException('Solo el administrador puede consultar este listado.');
  }
}
