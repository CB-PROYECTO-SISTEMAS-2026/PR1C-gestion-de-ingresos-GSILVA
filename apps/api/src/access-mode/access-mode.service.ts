import { ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';

@Injectable()
export class AccessModeService {
  constructor(private readonly prisma: PrismaService) {}
  private assertAdmin(session: any) { if (session?.user?.globalRole !== 'ADMIN') throw new ForbiddenException('Solo administración configura la modalidad de acceso.'); }
  async list(session: any) {
    this.assertAdmin(session);
    return this.prisma.events.findMany({ where: { status: { in: ['PROGRAMADO','ACTIVO'] } }, select: { id: true, name: true, start_at: true, access_mode: true, status: true }, orderBy: { start_at: 'asc' } });
  }
  async update(session: any, eventId: bigint, accessMode: 'PHYSICAL_WRISTBAND'|'VIRTUAL_QR') {
    this.assertAdmin(session);
    const event = await this.prisma.events.findUnique({ where: { id: eventId }, select: { id: true } });
    if (!event) throw new NotFoundException('Evento no encontrado.');
    return this.prisma.events.update({ where: { id: eventId }, data: { access_mode: accessMode }, select: { id: true, name: true, access_mode: true } });
  }
}
