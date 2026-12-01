import { ForbiddenException } from '@nestjs/common';
import { OrganizerDashboardService } from './organizer-dashboard.service';

describe('OrganizerDashboardService', () => {
  const prisma: any = {
    event_assignments: { findFirst: jest.fn().mockResolvedValue({ id: 3n }) },
    events: { findUnique: jest.fn().mockResolvedValue({ id: 4n, name: 'Festival UMA', max_capacity: 900, start_at: new Date(), end_at: new Date() }) },
    tickets: { count: jest.fn().mockResolvedValue(500) }, event_attendee_state: { count: jest.fn().mockResolvedValue(260) },
    wallet_transactions: { aggregate: jest.fn().mockResolvedValue({ _count: { _all: 30 }, _sum: { amount: '1200.00' } }) },
    sales: { aggregate: jest.fn().mockResolvedValue({ _count: { _all: 70 }, _sum: { total: '800.00' } }) },
    refunds: { aggregate: jest.fn().mockResolvedValue({ _count: { _all: 3 }, _sum: { amount: '90.00' } }) },
    event_businesses: { count: jest.fn().mockResolvedValue(8) },
  };
  const service = new OrganizerDashboardService(prisma);

  it('returns read-only metrics for the organizer assigned to the event', async () => {
    const result = await service.get({ user: { id: '2' }, currentAssignment: { id: '3', role: 'ORGANIZER', events: { id: '4' } } });
    expect(result).toMatchObject({ tickets: 500, attendance: 260, recharges: { count: 30, amount: '1200.00' }, sales: { count: 70, amount: '800.00' }, refunds: { count: 3, amount: '90.00' }, businesses: 8 });
  });

  it('does not return metrics without the organizer role and event context', async () => {
    await expect(service.get({ user: { id: '2' }, currentAssignment: { role: 'HELPER', events: { id: '4' } } })).rejects.toBeInstanceOf(ForbiddenException);
  });

  it('reports registered tickets against capacity without exceeding 100 percent', async () => {
    const report = await service.ticketCapacityReport({ user: { id: '2' }, currentAssignment: { id: '3', role: 'ORGANIZER', events: { id: '4' } } });
    expect(report).toMatchObject({ capacity: 900, tickets: 500, availableCapacity: 400, occupancyPercent: 55.6 });
  });

  it('reports refunds and expired balances from their event ledger records', async () => {
    prisma.refunds.aggregate.mockResolvedValueOnce({ _count: { _all: 3 }, _sum: { amount: '90.00' } });
    prisma.wallet_transactions.aggregate.mockResolvedValueOnce({ _count: { _all: 30 }, _sum: { amount: '1200.00' } }).mockResolvedValueOnce({ _count: { _all: 2 }, _sum: { amount: '-12.50' } });
    const report = await service.refundExpirationReport({ user: { id: '2' }, currentAssignment: { id: '3', role: 'ORGANIZER', events: { id: '4' } } });
    expect(report).toMatchObject({ refunds: { count: 3, amount: '90.00' }, expiredBalances: { count: 2, amount: '12.50' } });
    expect(prisma.wallet_transactions.aggregate).toHaveBeenCalledWith(expect.objectContaining({ where: { event_id: 4n, type: 'EXPIRACION', status: 'CONFIRMADA' } }));
  });
});
