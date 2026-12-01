import { ForbiddenException } from '@nestjs/common';
import { HelperProductsService } from './helper-products.service';

describe('HelperProductsService', () => {
  const prisma = { event_assignments: { findFirst: jest.fn() }, helper_assignments: { findMany: jest.fn() } } as any;
  const service = new HelperProductsService(prisma);
  beforeEach(() => jest.clearAllMocks());

  it('returns only available products from the helper stores in the selected event', async () => {
    prisma.event_assignments.findFirst.mockResolvedValue({ id: 10n });
    prisma.helper_assignments.findMany.mockResolvedValue([{ stores: { id: 4n, name: 'Puesto Norte', store_products: [{ price_override: '12.00', products: { id: 2n, name: 'Agua', description: null, base_price: '10.00' } }] } }]);
    const result = await service.list({ user: { id: '7' }, currentAssignment: { id: '10' } }, 3n);
    expect(prisma.helper_assignments.findMany).toHaveBeenCalledWith(expect.objectContaining({ where: expect.objectContaining({ user_id: 7n, event_id: 3n, status: 'ACTIVA' }) }));
    expect(result[0].products[0].price).toBe('12.00');
  });

  it('rejects requests without an active helper assignment', async () => {
    prisma.event_assignments.findFirst.mockResolvedValue(null);
    await expect(service.list({ user: { id: '7' }, currentAssignment: { id: '10' } }, 3n)).rejects.toBeInstanceOf(ForbiddenException);
    expect(prisma.helper_assignments.findMany).not.toHaveBeenCalled();
  });
});
