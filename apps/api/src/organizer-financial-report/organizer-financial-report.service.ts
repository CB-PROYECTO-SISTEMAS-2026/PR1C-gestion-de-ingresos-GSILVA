import { ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { serialize } from '../common/serialize';

@Injectable()
export class OrganizerFinancialReportService {
  constructor(private readonly prisma: PrismaService) {}

  async report(session: any, eventId: bigint) {
    const userId = BigInt(session?.user?.id ?? 0);
    if (!userId) throw new ForbiddenException('Inicia sesión para consultar el reporte.');
    const event = await this.prisma.events.findUnique({ where: { id: eventId }, select: { id: true, name: true } });
    if (!event) throw new NotFoundException('Evento no encontrado.');
    if (session?.user?.globalRole !== 'ADMIN') {
      const now = new Date();
      const assignment = await this.prisma.event_assignments.findFirst({ where: { id: BigInt(session?.currentAssignment?.id ?? 0), user_id: userId, event_id: eventId, role: 'ORGANIZER', status: 'ACTIVA', start_date: { lte: now }, OR: [{ end_date: null }, { end_date: { gt: now } }] }, select: { id: true } });
      if (!assignment) throw new ForbiddenException('Solo administración o el Organizador asignado puede consultar este reporte.');
    }
    const [recharges, sales] = await Promise.all([
      this.prisma.wallet_transactions.aggregate({ where: { event_id: eventId, type: 'RECARGA', status: 'CONFIRMADA' }, _count: { _all: true }, _sum: { amount: true } }),
      this.prisma.sales.aggregate({ where: { event_id: eventId, status: 'CONFIRMADA' }, _count: { _all: true }, _sum: { total: true } }),
    ]);
    return serialize({ event, recharges: { count: recharges._count._all, total: recharges._sum.amount ?? 0 }, sales: { count: sales._count._all, total: sales._sum.total ?? 0 } });
  }
}
