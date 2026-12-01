import { ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { serialize } from '../common/serialize';

@Injectable()
export class OrganizerDashboardService {
  constructor(private readonly prisma: PrismaService) {}

  async get(session: any) {
    const assignment = session.currentAssignment;
    if (!assignment || assignment.role !== 'ORGANIZER' || !assignment.events?.id) throw new ForbiddenException('Selecciona una asignación activa de Organizador.');
    const eventId = BigInt(assignment.events.id), userId = BigInt(session.user.id), now = new Date();
    const active = await this.prisma.event_assignments.findFirst({ where: { id: BigInt(assignment.id), user_id: userId, event_id: eventId, role: 'ORGANIZER', status: 'ACTIVA', start_date: { lte: now }, OR: [{ end_date: null }, { end_date: { gt: now } }] }, select: { id: true } });
    if (!active) throw new ForbiddenException('Tu asignación de Organizador no está activa para este evento.');
    const event = await this.prisma.events.findUnique({ where: { id: eventId }, select: { id: true, name: true, max_capacity: true, start_at: true, end_at: true } });
    if (!event) throw new NotFoundException('No se encontró el evento asignado.');
    const [tickets, attendance, recharges, sales, refunds, businesses] = await Promise.all([
      this.prisma.tickets.count({ where: { event_id: eventId, status: { notIn: ['CANCELADO', 'RECHAZADO'] } } }),
      this.prisma.event_attendee_state.count({ where: { event_id: eventId, presence_status: 'DENTRO' } }),
      this.prisma.wallet_transactions.aggregate({ where: { event_id: eventId, type: 'RECARGA', status: 'CONFIRMADA' }, _sum: { amount: true }, _count: { _all: true } }),
      this.prisma.sales.aggregate({ where: { event_id: eventId, status: 'CONFIRMADA' }, _sum: { total: true }, _count: { _all: true } }),
      this.prisma.refunds.aggregate({ where: { event_id: eventId }, _sum: { amount: true }, _count: { _all: true } }),
      this.prisma.event_businesses.count({ where: { event_id: eventId } }),
    ]);
    return serialize({ event, capacity: event.max_capacity, tickets, attendance, recharges: { count: recharges._count._all, amount: recharges._sum.amount ?? 0 }, sales: { count: sales._count._all, amount: sales._sum.total ?? 0 }, refunds: { count: refunds._count._all, amount: refunds._sum.amount ?? 0 }, businesses });
  }

  async ticketCapacityReport(session: any) {
    const dashboard: any = await this.get(session);
    const capacity = Number(dashboard.capacity), tickets = Number(dashboard.tickets);
    return serialize({ event: dashboard.event, capacity, tickets, availableCapacity: Math.max(0, capacity - tickets), occupancyPercent: capacity > 0 ? Math.min(100, Number(((tickets / capacity) * 100).toFixed(1))) : 0 });
  }

  async refundExpirationReport(session: any) {
    const dashboard: any = await this.get(session);
    const eventId = BigInt(dashboard.event.id);
    const [refunds, expirations] = await Promise.all([
      this.prisma.refunds.aggregate({ where: { event_id: eventId }, _sum: { amount: true }, _count: { _all: true } }),
      this.prisma.wallet_transactions.aggregate({ where: { event_id: eventId, type: 'EXPIRACION', status: 'CONFIRMADA' }, _sum: { amount: true }, _count: { _all: true } }),
    ]);
    return serialize({ event: dashboard.event, refunds: { count: refunds._count._all, amount: refunds._sum.amount ?? 0 }, expiredBalances: { count: expirations._count._all, amount: Math.abs(Number(expirations._sum.amount ?? 0)).toFixed(2) } });
  }
}
