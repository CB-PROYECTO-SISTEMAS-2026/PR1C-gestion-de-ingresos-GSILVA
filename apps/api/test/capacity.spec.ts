import { BadRequestException, ConflictException } from '@nestjs/common';
import { EventManagementService } from '../src/event-management/event-management.service';
import { PrismaService } from '../src/prisma/prisma.service';

describe('EventManagementService capacity guard', () => {
  const makeTransaction = (maxCapacity: number, confirmed: number, reserved: number) => ({
    $queryRaw: jest.fn().mockResolvedValue([]),
    events: { findUnique: jest.fn().mockResolvedValue({ max_capacity: maxCapacity }) },
    tickets: { count: jest.fn().mockResolvedValueOnce(confirmed).mockResolvedValueOnce(reserved) },
  });
  const service = new EventManagementService({} as PrismaService);

  it('rejects invalid quantities before checking capacity', async () => {
    const tx = makeTransaction(10, 0, 0);
    await expect(service.assertCapacity(1n, 0, tx as never)).rejects.toBeInstanceOf(BadRequestException);
    expect(tx.$queryRaw).not.toHaveBeenCalled();
  });

  it('locks the event and returns current capacity when enough seats remain', async () => {
    const tx = makeTransaction(10, 4, 2);
    await expect(service.assertCapacity(1n, 3, tx as never)).resolves.toMatchObject({ total: 10, confirmed: 4, reserved: 2, available: 4 });
    expect(tx.$queryRaw).toHaveBeenCalledTimes(1);
  });

  it('rejects quantities that would oversell the event', async () => {
    const tx = makeTransaction(10, 8, 1);
    await expect(service.assertCapacity(1n, 2, tx as never)).rejects.toBeInstanceOf(ConflictException);
    expect(tx.$queryRaw).toHaveBeenCalledTimes(1);
  });
});
