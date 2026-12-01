import { EventListingService } from './event-listing.service';
import { ForbiddenException } from '@nestjs/common';

describe('EventListingService', () => {
  it('requires an administrator and applies search and status filters', async () => {
    const prisma: any = { events: { findMany: jest.fn().mockResolvedValue([]) } };
    const service = new EventListingService(prisma, {} as any);
    await expect(service.list({ user: { globalRole: 'USER' } })).rejects.toBeInstanceOf(ForbiddenException);
    await service.list({ user: { globalRole: 'ADMIN' } }, 'Neon', 'ACTIVO');
    expect(prisma.events.findMany).toHaveBeenCalledWith(expect.objectContaining({
      where: expect.objectContaining({
        status: 'ACTIVO',
        OR: expect.arrayContaining([
          { name: { contains: 'Neon', mode: 'insensitive' } },
          { location: { contains: 'Neon', mode: 'insensitive' } },
          { organizations: { name: { contains: 'Neon', mode: 'insensitive' } } },
        ]),
      }),
      orderBy: { start_at: 'asc' },
    }));
  });

  it('returns all statuses when the filter is Todos', async () => {
    const prisma: any = { events: { findMany: jest.fn().mockResolvedValue([]) } };
    const service = new EventListingService(prisma, {} as any);
    await service.list({ user: { globalRole: 'ADMIN' } }, '', 'todos');
    expect(prisma.events.findMany.mock.calls[0][0].where).toEqual({});
  });

  it('opens the selected event workspace by its identifier', async () => {
    const event = { id: 12n, name: 'Neon Pulse', organizations: { id: 3n, name: 'UMA' } };
    const prisma: any = { events: { findUnique: jest.fn().mockResolvedValue(event) } };
    const service = new EventListingService(prisma, {} as any);
    await expect(service.detail({ user: { globalRole: 'ADMIN' } }, 12n)).resolves.toMatchObject({ id: '12', name: 'Neon Pulse' });
    expect(prisma.events.findUnique).toHaveBeenCalledWith(expect.objectContaining({ where: { id: 12n } }));
  });

  it('rejects access to another event workspace without administrator role', async () => {
    const prisma: any = { events: { findUnique: jest.fn() } };
    const service = new EventListingService(prisma, {} as any);
    await expect(service.detail({ user: { globalRole: 'USER' } }, 12n)).rejects.toBeInstanceOf(ForbiddenException);
    expect(prisma.events.findUnique).not.toHaveBeenCalled();
  });
});
