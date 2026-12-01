import { ForbiddenException } from '@nestjs/common';
import { BusinessProductsService } from './business-products.service';

describe('BusinessProductsService', () => {
  const linked = [{ business_id: 6n, businesses: { id: 6n, name: 'Puesto UMA' } }];
  const prisma = {
    event_assignments: { findFirst: jest.fn().mockResolvedValue({ id: 4n }) },
    event_businesses: { findMany: jest.fn().mockResolvedValue(linked) },
    products: { findMany: jest.fn(), create: jest.fn().mockResolvedValue({ id: 9n }) },
  } as any;
  const service = new BusinessProductsService(prisma);
  beforeEach(() => jest.clearAllMocks());

  it('lists products only for businesses linked to the operator in the active event', async () => {
    prisma.products.findMany.mockResolvedValue([]);
    const result = await service.list({ user: { id: '12' } }, 3n);
    expect(prisma.event_assignments.findFirst).toHaveBeenCalledWith(expect.objectContaining({ where: expect.objectContaining({ user_id: 12n, event_id: 3n, role: 'BUSINESS_USER' }) }));
    expect(prisma.products.findMany).toHaveBeenCalledWith(expect.objectContaining({ where: { business_id: { in: [6n] } } }));
    expect(result.businesses[0].name).toBe('Puesto UMA');
  });

  it('refuses to create a product under an unrelated business', async () => {
    await expect(service.create({ user: { id: '12' } }, 3n, { businessId: '99', name: 'Agua', basePrice: 5 })).rejects.toBeInstanceOf(ForbiddenException);
    expect(prisma.products.create).not.toHaveBeenCalled();
  });
});
