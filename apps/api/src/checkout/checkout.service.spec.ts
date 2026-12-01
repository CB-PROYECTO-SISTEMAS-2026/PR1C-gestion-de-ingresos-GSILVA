import { ConflictException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { CheckoutService } from './checkout.service';

describe('CheckoutService', () => {
  const event = { id: 10n, name: 'Neon Pulse', max_capacity: 4, status: 'PROGRAMADO', end_at: new Date(Date.now() + 86_400_000) };
  const ticketType = { id: 21n, event_id: 10n, name: 'General', price: new Prisma.Decimal(50), quota: 4, is_active: true };
  function setup() {
    const tx: any = {
      $queryRaw: jest.fn().mockResolvedValue([event]),
      ticket_types: { findMany: jest.fn().mockResolvedValue([ticketType]) },
      tickets: { count: jest.fn().mockResolvedValue(0), createMany: jest.fn().mockResolvedValue({ count: 2 }) },
      users: { findMany: jest.fn().mockResolvedValue([]) },
      orders: { create: jest.fn().mockResolvedValue({ id: 30n, status: 'ESPERANDO_PAGO' }) },
    };
    const prisma: any = {
      $transaction: jest.fn((callback) => callback(tx)),
      users: { findUnique: jest.fn().mockResolvedValue({ id: 5n, email: 'ana@uma.bo', status: 'ACTIVE' }) },
      events: { findFirst: jest.fn().mockResolvedValue({ id: 10n, max_capacity: 4, ticket_types: [ticketType] }) },
      tickets: { count: jest.fn().mockResolvedValue(0) },
    };
    return { prisma, tx, service: new CheckoutService(prisma) };
  }

  it('returns ticket availability by event and ticket type', async () => {
    const { service } = setup();
    await expect(service.availability(10n)).resolves.toMatchObject({ eventId: '10', eventAvailable: 4, types: [{ id: '21', name: 'General', quota: 4, available: 4 }] });
  });

  it('creates an order preserving the selected event, type, buyer, amount and quantity', async () => {
    const { service, tx } = setup();
    await service.create(5n, 10n, { lines: [{ ticketTypeId: '21', quantity: 2 }] });
    expect(tx.orders.create).toHaveBeenCalledWith(expect.objectContaining({ data: expect.objectContaining({ event_id: 10n, buyer_user_id: 5n, reserved_quantity: 2, status: 'ESPERANDO_PAGO' }) }));
    expect(tx.tickets.createMany).toHaveBeenCalledWith({ data: expect.arrayContaining([expect.objectContaining({ event_id: 10n, ticket_type_id: 21n, beneficiary_user_id: 5n, beneficiary_email: 'ana@uma.bo' })]) });
  });

  it('rejects a purchase that exceeds the event capacity', async () => {
    const { service, tx } = setup();
    tx.tickets.count.mockResolvedValueOnce(4);
    await expect(service.create(5n, 10n, { lines: [{ ticketTypeId: '21', quantity: 1 }] })).rejects.toBeInstanceOf(ConflictException);
    expect(tx.orders.create).not.toHaveBeenCalled();
  });

  it('rejects a purchase that exceeds the selected type quota', async () => {
    const { service, tx } = setup();
    tx.ticket_types.findMany.mockResolvedValue([{ ...ticketType, quota: 2 }]);
    tx.tickets.count.mockResolvedValueOnce(0).mockResolvedValueOnce(1);
    await expect(service.create(5n, 10n, { lines: [{ ticketTypeId: '21', quantity: 2 }] })).rejects.toBeInstanceOf(ConflictException);
    expect(tx.orders.create).not.toHaveBeenCalled();
  });

  it('keeps buyer and third-party beneficiary as separate identities', async () => {
    const { service, tx } = setup();
    tx.users.findMany.mockResolvedValue([{ id: 9n, email: 'friend@example.com' }]);
    await service.create(5n, 10n, { lines: [{ ticketTypeId: '21', quantity: 1, beneficiaries: [{ name: 'Sam', email: 'friend@example.com' }] }] });
    expect(tx.orders.create).toHaveBeenCalledWith(expect.objectContaining({ data: expect.objectContaining({ buyer_user_id: 5n }) }));
    expect(tx.tickets.createMany).toHaveBeenCalledWith({ data: [expect.objectContaining({ beneficiary_user_id: 9n, beneficiary_email: 'friend@example.com', beneficiary_name: 'Sam' })] });
  });
});
