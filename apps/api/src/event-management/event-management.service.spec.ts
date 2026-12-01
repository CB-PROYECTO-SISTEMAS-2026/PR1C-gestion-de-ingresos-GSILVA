import { BadRequestException, ForbiddenException } from '@nestjs/common';
import { EventAccessMode } from './event-management.dto';
import { EventManagementService } from './event-management.service';

describe('EventManagementService', () => {
  const future = (minutes: number) => new Date(Date.now() + minutes * 60_000).toISOString();
  const dto = { name: 'Neon Pulse', description: 'Concierto', organizationName: 'UMA', startAt: future(60), endAt: future(180), location: 'La Paz', maxCapacity: 100, accessMode: EventAccessMode.VIRTUAL_QR };

  function setup() {
    const tx: any = { organizations: { create: jest.fn().mockResolvedValue({ id: 9n }) }, events: { create: jest.fn().mockResolvedValue({ id: 5n, name: dto.name }) } };
    const prisma: any = { $transaction: jest.fn((callback) => callback(tx)), events: { findUnique: jest.fn(), update: jest.fn().mockResolvedValue({ id: 5n, name: 'Neon Pulse editado' }) } };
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
    const { prisma, service } = setup();
    prisma.events.findUnique.mockResolvedValue({ id: 5n, start_at: new Date(dto.startAt), end_at: new Date(dto.endAt) });
    await service.update({ user: { globalRole: 'ADMIN' } }, 5n, { name: 'Neon Pulse editado' });
    expect(prisma.events.update).toHaveBeenCalledWith(expect.objectContaining({ where: { id: 5n }, data: { name: 'Neon Pulse editado' } }));
    expect(prisma.$transaction).not.toHaveBeenCalled();
  });
});
