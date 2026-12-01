import { ForbiddenException } from '@nestjs/common';
import { OrganizerFinancialReportService } from './organizer-financial-report.service';

describe('OrganizerFinancialReportService', () => {
  const prisma: any = {
    events: { findUnique: jest.fn().mockResolvedValue({ id: 4n, name: 'Festival UMA' }) },
    event_assignments: { findFirst: jest.fn().mockResolvedValue({ id: 3n }) },
    wallet_transactions: { aggregate: jest.fn().mockResolvedValue({ _count: { _all: 12 }, _sum: { amount: '500.00' } }) },
    sales: { aggregate: jest.fn().mockResolvedValue({ _count: { _all: 20 }, _sum: { total: '350.00' } }) },
  };
  const service = new OrganizerFinancialReportService(prisma);

  it('returns confirmed event recharge and sales totals as aggregates', async () => {
    const result = await service.report({ user: { id: '2', globalRole: 'USER' }, currentAssignment: { id: '3' } }, 4n);
    expect(result).toMatchObject({ recharges: { count: 12, total: '500.00' }, sales: { count: 20, total: '350.00' } });
    expect(prisma.wallet_transactions.aggregate).toHaveBeenCalledWith(expect.objectContaining({ where: { event_id: 4n, type: 'RECARGA', status: 'CONFIRMADA' } }));
    expect(prisma.sales.aggregate).toHaveBeenCalledWith(expect.objectContaining({ where: { event_id: 4n, status: 'CONFIRMADA' } }));
  });

  it('denies users without an active organizer assignment', async () => {
    prisma.event_assignments.findFirst.mockResolvedValueOnce(null);
    await expect(service.report({ user: { id: '2' }, currentAssignment: { id: '3' } }, 4n)).rejects.toBeInstanceOf(ForbiddenException);
  });
});
