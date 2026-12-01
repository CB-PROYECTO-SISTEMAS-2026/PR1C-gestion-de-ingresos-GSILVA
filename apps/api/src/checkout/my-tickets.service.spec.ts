import { MyTicketsService } from './my-tickets.service';

describe('MyTicketsService', () => {
  it('returns only approved valid tickets for the authenticated beneficiary', async () => {
    const prisma: any = { tickets: { findMany: jest.fn().mockResolvedValue([{ id: 1n, beneficiary_name: 'Ana', unit_price_snapshot: '50', events: { id: 9n, name: 'Neon Pulse' }, ticket_types: { id: 2n, name: 'VIP' }, orders: { status: 'APROBADA' } }]) } };
    const service = new MyTicketsService(prisma);
    await expect(service.list(7n)).resolves.toMatchObject([{ id: '1', event: { id: '9', name: 'Neon Pulse' }, ticketType: { id: '2', name: 'VIP' }, status: 'APROBADA' }]);
    expect(prisma.tickets.findMany).toHaveBeenCalledWith(expect.objectContaining({ where: { beneficiary_user_id: 7n, status: 'VALIDA', orders: { status: 'APROBADA' } } }));
  });
});
