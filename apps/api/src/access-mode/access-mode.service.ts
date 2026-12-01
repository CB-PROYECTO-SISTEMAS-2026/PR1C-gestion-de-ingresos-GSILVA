import { ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';

@Injectable()
export class AccessModeService {
  constructor(private readonly prisma: PrismaService) {}
  private assertAdmin(session: any) { if (session?.user?.globalRole !== 'ADMIN') throw new ForbiddenException('Solo administración configura la modalidad de acceso.'); }
  async list(session: any) {
    this.assertAdmin(session);
    const events = await this.prisma.events.findMany({ where: { status: { in: ['PROGRAMADO','ACTIVO'] } }, select: { id: true, name: true, start_at: true, access_mode: true, wristband_cutoff_at: true, status: true }, orderBy: { start_at: 'asc' } });
    return events.map((event) => ({ ...event, effectiveAccessMode: event.access_mode === 'VIRTUAL_QR' || (event.wristband_cutoff_at !== null && event.wristband_cutoff_at <= new Date()) ? 'VIRTUAL_QR' : 'PHYSICAL_WRISTBAND' }));
  }
  async update(session: any, eventId: bigint, accessMode: 'PHYSICAL_WRISTBAND'|'VIRTUAL_QR', wristbandCutoffAt?: string | null) {
    this.assertAdmin(session);
    const event = await this.prisma.events.findUnique({ where: { id: eventId }, select: { id: true } });
    if (!event) throw new NotFoundException('Evento no encontrado.');
    return this.prisma.events.update({ where: { id: eventId }, data: { access_mode: accessMode, ...(accessMode === 'VIRTUAL_QR' ? { wristband_cutoff_at: null } : wristbandCutoffAt !== undefined ? { wristband_cutoff_at: wristbandCutoffAt ? new Date(wristbandCutoffAt) : null } : {}) }, select: { id: true, name: true, access_mode: true, wristband_cutoff_at: true } });
  }
}
