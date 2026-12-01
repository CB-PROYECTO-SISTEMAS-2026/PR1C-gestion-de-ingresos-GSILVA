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

  it('limits organizer data to event context and aggregates, never attendee personal data', async () => {
    const result = await service.get({ user: { id: '2' }, currentAssignment: { id: '3', role: 'ORGANIZER', events: { id: '4' } } });
    expect(Object.keys(result).sort()).toEqual(['attendance', 'businesses', 'capacity', 'event', 'recharges', 'refunds', 'sales', 'tickets']);
    expect(Object.keys(result.event).sort()).toEqual(['end_at', 'id', 'max_capacity', 'name', 'start_at']);
    expect(result).not.toHaveProperty('email');
    expect(result).not.toHaveProperty('phone');
    expect(result).not.toHaveProperty('attendees');
  });

  it('does not return metrics without the organizer role and event context', async () => {
    await expect(service.get({ user: { id: '2' }, currentAssignment: { role: 'HELPER', events: { id: '4' } } })).rejects.toBeInstanceOf(ForbiddenException);
  });
});
