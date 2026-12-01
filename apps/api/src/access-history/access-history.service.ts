import { ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { serialize } from '../common/serialize';

@Injectable()
export class AccessHistoryService {
  constructor(private readonly prisma: PrismaService) {}

  async list(session: any, eventId: bigint) {
    const userId = BigInt(session?.user?.id ?? 0);
    if (!userId) throw new ForbiddenException('Inicia sesión para consultar el historial.');
    const event = await this.prisma.events.findUnique({ where: { id: eventId }, select: { id: true } });
    if (!event) throw new NotFoundException('Evento no encontrado.');
    if (session.user.globalRole !== 'ADMIN') {
      const assignment = await this.prisma.event_assignments.findFirst({ where: { user_id: userId, event_id: eventId, role: 'SUPERVISOR', scope: { in: ['ACCESOS', 'AMBOS'] }, status: 'ACTIVA', start_date: { lte: new Date() }, OR: [{ end_date: null }, { end_date: { gt: new Date() } }] }, select: { id: true } });
      if (!assignment) throw new ForbiddenException('Solo administración o supervisores de acceso asignados pueden ver este historial.');
    }
    const rows = await this.prisma.access_logs.findMany({
      where: { event_id: eventId },
      select: {
        id: true, event_id: true, action: true, result: true, reason: true, created_at: true,
        users_access_logs_user_idTousers: { select: { id: true, first_name: true, last_name: true, document_number: true } },
        users_access_logs_supervisor_idTousers: { select: { id: true, first_name: true, last_name: true } },
        access_credentials: { select: { id: true, public_code: true, status: true } },
      },
      orderBy: [{ created_at: 'desc' }, { id: 'desc' }], take: 500,
    });
    return serialize(rows.map((row) => ({
      id: row.id, eventId: row.event_id, user: row.users_access_logs_user_idTousers,
      qr: row.access_credentials, supervisor: row.users_access_logs_supervisor_idTousers,
      action: row.action, result: row.result, reason: row.reason, occurredAt: row.created_at,
    })));
  }
}
