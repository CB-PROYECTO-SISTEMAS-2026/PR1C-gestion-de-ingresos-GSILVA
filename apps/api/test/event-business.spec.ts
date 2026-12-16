import { EventManagementService } from '../src/event-management/event-management.service';

const admin = { user: { id: '1', globalRole: 'ADMIN' } };

describe('negocios y eventos', () => {
  it('vincula el negocio y habilita a sus usuarios existentes incluso si el evento es futuro', async () => {
    const tx: any = {
      businesses: { findMany: jest.fn().mockResolvedValue([{ id: 7n }]) },
      event_businesses: { createMany: jest.fn() },
      business_memberships: { findMany: jest.fn().mockResolvedValue([{ user_id: 5n }, { user_id: 6n }]) },
      event_assignments: { findMany: jest.fn().mockResolvedValue([{ user_id: 5n }]), createMany: jest.fn() },
      audit_logs: { create: jest.fn() },
    };
    const prisma: any = { events: { findUnique: jest.fn().mockResolvedValue({ id: 3n, start_at: new Date('2030-01-01') }) }, $transaction: jest.fn(async (action: any) => action(tx)) };
    const service = new EventManagementService(prisma);
    jest.spyOn(service, 'detail').mockResolvedValue({ id: '3' } as any);
    await service.addBusiness(admin, 3n, { businessId: '7' });
    expect(tx.event_businesses.createMany).toHaveBeenCalledWith({ data: [{ event_id: 3n, business_id: 7n }], skipDuplicates: true });
    expect(tx.event_assignments.createMany).toHaveBeenCalledWith({ data: [{ event_id: 3n, user_id: 6n, role: 'BUSINESS_USER' }] });
    expect(prisma.$transaction.mock.calls[0][1]).toMatchObject({ timeout: 15_000 });
  });

  it('rechaza negocio inexistente antes de crear asignaciones', async () => {
    const tx: any = { businesses: { findMany: jest.fn().mockResolvedValue([]) }, event_businesses: { createMany: jest.fn() } };
    const prisma: any = { events: { findUnique: jest.fn().mockResolvedValue({ id: 3n }) }, $transaction: jest.fn(async (action: any) => action(tx)) };
    await expect(new EventManagementService(prisma).addBusiness(admin, 3n, { businessId: '7' })).rejects.toThrow('inexistente');
    expect(tx.event_businesses.createMany).not.toHaveBeenCalled();
  });
});
