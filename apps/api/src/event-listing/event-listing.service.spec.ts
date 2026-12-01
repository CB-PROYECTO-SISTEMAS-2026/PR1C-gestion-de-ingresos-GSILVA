import { EventListingService } from './event-listing.service';
import { ForbiddenException } from '@nestjs/common';

describe('EventListingService', () => {
  it('requires an administrator and applies search and status filters', async () => {
    const prisma: any = { events: { findMany: jest.fn().mockResolvedValue([]) } };
    const service = new EventListingService(prisma);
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
    const service = new EventListingService(prisma);
    await service.list({ user: { globalRole: 'ADMIN' } }, '', 'todos');
    expect(prisma.events.findMany.mock.calls[0][0].where).toEqual({});
  });
});
