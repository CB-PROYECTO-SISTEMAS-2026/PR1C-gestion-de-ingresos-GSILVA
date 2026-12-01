import { ConflictException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { CheckoutService } from './checkout.service';

describe('CheckoutService', () => {
  const event = { id: 10n, name: 'Neon Pulse', max_capacity: 4, status: 'PROGRAMADO', end_at: new Date(Date.now() + 86_400_000), bank_qr_asset_id: 50n };
  const ticketType = { id: 21n, event_id: 10n, name: 'General', price: new Prisma.Decimal(50), quota: 4, is_active: true };
  function setup() {
    const tx: any = {
      $queryRaw: jest.fn().mockResolvedValue([event]),
      ticket_types: { findMany: jest.fn().mockResolvedValue([ticketType]) },
      tickets: { count: jest.fn().mockResolvedValue(0), createMany: jest.fn().mockResolvedValue({ count: 2 }), create: jest.fn().mockResolvedValue({ id: 70n }) },
      invitations: { create: jest.fn().mockResolvedValue({ id: 80n }) },
      users: { findMany: jest.fn().mockResolvedValue([]) },
      orders: { create: jest.fn().mockResolvedValue({ id: 30n, status: 'ESPERANDO_PAGO' }) },
    };
    const prisma: any = {
      $transaction: jest.fn((callback) => callback(tx)),
      users: { findUnique: jest.fn().mockResolvedValue({ id: 5n, email: 'ana@uma.bo', status: 'ACTIVE' }) },
      events: { findFirst: jest.fn().mockResolvedValue({ id: 10n, max_capacity: 4, bank_instructions: 'Paga en la cuenta indicada', media_assets_events_bank_qr_asset_idTomedia_assets: { url: 'https://qr.example/1.png' }, ticket_types: [ticketType] }) },
      tickets: { count: jest.fn().mockResolvedValue(0) },
    };
    const mail = { sendTicketInvitation: jest.fn().mockResolvedValue(undefined) } as any;
    return { prisma, tx, mail, service: new CheckoutService(prisma, mail) };
  }

  it('returns ticket availability by event and ticket type', async () => {
    const { service, prisma } = setup();
    await expect(service.availability(10n)).resolves.toMatchObject({ eventId: '10', eventAvailable: 4, bankQrUrl: 'https://qr.example/1.png', usesExternalPayment: true, types: [{ id: '21', name: 'General', quota: 4, available: 4 }] });
    expect(prisma.tickets.count).toHaveBeenCalledWith(expect.objectContaining({ where: expect.objectContaining({ orders: { OR: expect.arrayContaining([expect.objectContaining({ status: 'ESPERANDO_PAGO', reservation_expires_at: { gt: expect.any(Date) } })]) } }) }));
  });

  it('creates an order preserving the selected event, type, buyer, amount and quantity', async () => {
    const { service, tx } = setup();
    await service.create(5n, 10n, { lines: [{ ticketTypeId: '21', quantity: 2 }] });
    expect(tx.orders.create).toHaveBeenCalledWith(expect.objectContaining({ data: expect.objectContaining({ event_id: 10n, buyer_user_id: 5n, reserved_quantity: 2, status: 'ESPERANDO_PAGO', reservation_expires_at: expect.any(Date) }) }));
    expect(tx.tickets.create).toHaveBeenCalledWith({ data: expect.objectContaining({ event_id: 10n, ticket_type_id: 21n, beneficiary_user_id: 5n, beneficiary_email: 'ana@uma.bo' }), select: { id: true } });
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
    expect(tx.tickets.create).toHaveBeenCalledWith({ data: expect.objectContaining({ beneficiary_user_id: 9n, beneficiary_email: 'friend@example.com', beneficiary_name: 'Sam' }), select: { id: true } });
  });

  it('creates an email-linked invitation for an unregistered beneficiary without creating a password', async () => {
    const { service, tx, mail } = setup();
    const result = await service.create(5n, 10n, { lines: [{ ticketTypeId: '21', quantity: 1, beneficiaries: [{ name: 'Alex', email: 'alex@example.com' }] }] });
    expect(tx.invitations.create).toHaveBeenCalledWith({ data: expect.objectContaining({ ticket_id: 70n, email: 'alex@example.com', status: 'PENDIENTE' }) });
    expect(mail.sendTicketInvitation).toHaveBeenCalledWith('alex@example.com', 'Alex', 'Neon Pulse', expect.stringMatching(/^[a-f0-9]{64}$/));
    expect(result.invitationWarning).toBeNull();
    expect(tx.users.findMany).toHaveBeenCalled();
  });
});
