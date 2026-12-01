import { BadRequestException, ConflictException, ForbiddenException } from '@nestjs/common';
import { EventAccessMode } from './event-management.dto';
import { EventManagementService } from './event-management.service';

describe('EventManagementService', () => {
  const future = (minutes: number) => new Date(Date.now() + minutes * 60_000).toISOString();
  const dto = { name: 'Neon Pulse', description: 'Concierto', organizationName: 'UMA', startAt: future(60), endAt: future(180), location: 'La Paz', maxCapacity: 100, accessMode: EventAccessMode.VIRTUAL_QR };

  function setup() {
    const tx: any = {
      $queryRaw: jest.fn().mockResolvedValue([{ id: 5n, start_at: new Date(dto.startAt), end_at: new Date(dto.endAt), max_capacity: 100 }]),
      organizations: { create: jest.fn().mockResolvedValue({ id: 9n }) },
      events: { create: jest.fn().mockResolvedValue({ id: 5n, name: dto.name }), update: jest.fn().mockResolvedValue({ id: 5n, name: 'Neon Pulse editado' }) },
      tickets: { count: jest.fn().mockResolvedValue(0) },
      ticket_types: { aggregate: jest.fn().mockResolvedValue({ _sum: { quota: 20 } }), create: jest.fn().mockResolvedValue({ id: 15n }), findFirst: jest.fn().mockResolvedValue({ id: 6n, quota: 30 }), update: jest.fn().mockResolvedValue({ id: 6n, quota: 50 }) },
      event_businesses: { findFirst: jest.fn().mockResolvedValue(null), create: jest.fn().mockResolvedValue({ id: 2n }), findMany: jest.fn().mockResolvedValue([]) },
      event_stores: { findFirst: jest.fn().mockResolvedValue(null), create: jest.fn().mockResolvedValue({ id: 3n }) },
      helper_assignments: { findFirst: jest.fn().mockResolvedValue(null), findMany: jest.fn().mockResolvedValue([]), create: jest.fn().mockResolvedValue({ id: 21n }) },
      event_assignments: { findFirst: jest.fn().mockResolvedValue(null), create: jest.fn().mockResolvedValue({ id: 18n }) },
    };
    const prisma: any = {
      $transaction: jest.fn((callback) => callback(tx)),
      events: { findUnique: jest.fn(), update: jest.fn() },
      tickets: { count: jest.fn() },
      users: { findFirst: jest.fn().mockResolvedValue({ id: 17n }) },
      event_stores: { findFirst: jest.fn() },
      event_assignments: { findMany: jest.fn().mockResolvedValue([]), findFirst: jest.fn(), create: jest.fn().mockResolvedValue({ id: 18n, user_id: 17n, event_id: 5n, role: 'ORGANIZER' }) },
      helper_assignments: { findMany: jest.fn().mockResolvedValue([]) },
      businesses: { findMany: jest.fn().mockResolvedValue([]), findUnique: jest.fn().mockResolvedValue({ id: 4n, stores: [{ id: 8n }, { id: 9n }] }) },
    };
    return { tx, prisma, service: new EventManagementService(prisma) };
  }

  it('creates an event and its organization in one transaction for an administrator', async () => {
    const { tx, prisma, service } = setup();
    await service.create({ user: { globalRole: 'ADMIN' } }, dto);
    expect(prisma.$transaction).toHaveBeenCalledTimes(1);
    expect(tx.organizations.create).toHaveBeenCalledWith({ data: { name: 'UMA' } });
    expect(tx.events.create).toHaveBeenCalledWith(expect.objectContaining({ data: expect.objectContaining({ organization_id: 9n, name: 'Neon Pulse', status: 'PROGRAMADO' }) }));
  });

  it('rejects non-admins and invalid event date windows', async () => {
    const { service } = setup();
    await expect(service.create({ user: { globalRole: 'USER' } }, dto)).rejects.toBeInstanceOf(ForbiddenException);
    await expect(service.create({ user: { globalRole: 'ADMIN' } }, { ...dto, endAt: dto.startAt })).rejects.toBeInstanceOf(BadRequestException);
  });

  it('updates event fields without creating or changing the organization', async () => {
    const { tx, prisma, service } = setup();
    await service.update({ user: { globalRole: 'ADMIN' } }, 5n, { name: 'Neon Pulse editado' });
    expect(tx.events.update).toHaveBeenCalledWith(expect.objectContaining({ where: { id: 5n }, data: { name: 'Neon Pulse editado' } }));
    expect(prisma.$transaction).toHaveBeenCalledTimes(1);
  });

  it('reports confirmed, reserved and available capacity', async () => {
    const { prisma, service } = setup();
    prisma.events.findUnique.mockResolvedValue({ max_capacity: 100 });
    prisma.tickets.count.mockResolvedValueOnce(30).mockResolvedValueOnce(12);
    await expect(service.capacity({ user: { globalRole: 'ADMIN' } }, 5n)).resolves.toMatchObject({ total: 100, confirmed: 30, reserved: 12, available: 58 });
  });

  it('assigns an active helper only to a store attached to the event', async () => {
    const { tx, prisma, service } = setup();
    prisma.events.findUnique.mockResolvedValue({ id: 5n });
    prisma.event_stores.findFirst = jest.fn().mockResolvedValue({ id: 30n, stores: { id: 8n, name: 'Tienda Norte' } });
    prisma.users.findFirst.mockResolvedValue({ id: 17n, first_name: 'Ana', last_name: 'Rojas', email: 'ana@example.com' });
    await service.assignHelper({ user: { globalRole: 'ADMIN' } }, 5n, { email: 'ana@example.com', storeId: '8' });
    expect(tx.event_assignments.create).toHaveBeenCalledWith({ data: { event_id: 5n, user_id: 17n, role: 'HELPER', status: 'ACTIVA' }, select: { id: true } });
    expect(tx.helper_assignments.create).toHaveBeenCalledWith(expect.objectContaining({ data: { event_id: 5n, user_id: 17n, store_id: 8n, status: 'ACTIVA' } }));
  });

  it('rejects assigning a helper to a store outside the event', async () => {
    const { prisma, service } = setup();
    prisma.events.findUnique.mockResolvedValue({ id: 5n });
    prisma.event_stores.findFirst = jest.fn().mockResolvedValue(null);
    await expect(service.assignHelper({ user: { globalRole: 'ADMIN' } }, 5n, { email: 'ana@example.com', storeId: '999' })).rejects.toBeInstanceOf(BadRequestException);
  });

  it('prevents an aforo reduction below confirmed tickets and active reservations', async () => {
    const { tx, service } = setup();
    tx.tickets.count.mockResolvedValueOnce(40).mockResolvedValueOnce(15);
    await expect(service.update({ user: { globalRole: 'ADMIN' } }, 5n, { maxCapacity: 54 })).rejects.toBeInstanceOf(ConflictException);
    expect(tx.events.update).not.toHaveBeenCalled();
  });

  it('creates a price and quantity configuration without exceeding event aforo', async () => {
    const { tx, service } = setup();
    await service.createTicketType({ user: { globalRole: 'ADMIN' } }, 5n, { name: 'General', price: 50, quota: 60 });
    expect(tx.ticket_types.create).toHaveBeenCalledWith({ data: { event_id: 5n, name: 'General', description: null, price: 50, quota: 60 } });
    tx.ticket_types.aggregate.mockResolvedValueOnce({ _sum: { quota: 80 } });
    await expect(service.createTicketType({ user: { globalRole: 'ADMIN' } }, 5n, { name: 'VIP', price: 100, quota: 30 })).rejects.toBeInstanceOf(ConflictException);
  });

  it('does not reduce a type quota below sold and reserved entries', async () => {
    const { tx, service } = setup();
    tx.tickets.count.mockResolvedValueOnce(15).mockResolvedValueOnce(5);
    await expect(service.updateTicketType({ user: { globalRole: 'ADMIN' } }, 5n, 6n, { quota: 19 })).rejects.toBeInstanceOf(ConflictException);
    expect(tx.ticket_types.update).not.toHaveBeenCalled();
  });

  it('assigns an active account to this event without changing its global role', async () => {
    const { prisma, service } = setup();
    prisma.events.findUnique.mockResolvedValue({ id: 5n });
    await service.assignOrganizer({ user: { globalRole: 'ADMIN' } }, 5n, { email: 'ORGANIZER@uma.bo' });
    expect(prisma.event_assignments.create).toHaveBeenCalledWith(expect.objectContaining({ data: { user_id: 17n, event_id: 5n, role: 'ORGANIZER', scope: null, status: 'ACTIVA' } }));
    expect(prisma.users.update).toBeUndefined();
  });

  it('keeps organizer assignment idempotent for the same event and account', async () => {
    const { prisma, service } = setup();
    prisma.events.findUnique.mockResolvedValue({ id: 5n });
    prisma.event_assignments.findFirst.mockResolvedValue({ id: 18n });
    await service.assignOrganizer({ user: { globalRole: 'ADMIN' } }, 5n, { email: 'organizer@uma.bo' });
    expect(prisma.event_assignments.create).not.toHaveBeenCalled();
  });

  it('relates a participating business and its stores to the selected event', async () => {
    const { tx, prisma, service } = setup();
    prisma.events.findUnique.mockResolvedValue({ id: 5n });
    await service.assignBusiness({ user: { globalRole: 'ADMIN' } }, 5n, { businessId: '4' });
    expect(tx.event_businesses.create).toHaveBeenCalledWith({ data: { event_id: 5n, business_id: 4n } });
    expect(tx.event_stores.create).toHaveBeenNthCalledWith(1, { data: { event_id: 5n, store_id: 8n } });
    expect(tx.event_stores.create).toHaveBeenNthCalledWith(2, { data: { event_id: 5n, store_id: 9n } });
  });
});
