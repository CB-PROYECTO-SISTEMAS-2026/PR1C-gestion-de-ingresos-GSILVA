import { EventManagementService } from '../src/event-management/event-management.service';

const admin = { user: { id: '1', globalRole: 'ADMIN' } };

describe('personal QPass por evento', () => {
  it('rechaza ayudantes y usuarios de negocio desde el panel administrativo', async () => {
    const service = new EventManagementService({} as any);
    await expect(service.addStaff(admin, 3n, { userId: '5', role: 'HELPER', storeId: '8' })).rejects.toThrow('personal operativo QPass');
    await expect(service.addStaff(admin, 3n, { userId: '5', role: 'BUSINESS_USER', businessId: '7' })).rejects.toThrow('personal operativo QPass');
  });

  it('asigna un recargador solo si la cuenta ya tiene ese rol activo', async () => {
    const tx: any = { users: { findFirst: jest.fn().mockResolvedValue({ id: 5n }) }, event_assignments: { findFirst: jest.fn().mockResolvedValueOnce({ id: 1n }).mockResolvedValueOnce(null), create: jest.fn().mockResolvedValue({ id: 9n }) }, audit_logs: { create: jest.fn() } };
    const prisma: any = { events: { findUnique: jest.fn().mockResolvedValue({ id: 3n }) }, event_assignments: { findFirst: jest.fn().mockResolvedValue({ id: 1n }) }, $transaction: (action: (value: any) => Promise<unknown>) => action(tx) };
    const result = await new EventManagementService(prisma).addStaff(admin, 3n, { userId: '5', role: 'RECARGADOR' });
    expect(result).toEqual({ id: '9' });
    expect(tx.event_assignments.create).toHaveBeenCalledWith({ data: { event_id: 3n, user_id: 5n, role: 'RECARGADOR', scope: undefined } });
    prisma.event_assignments.findFirst.mockResolvedValue(null);
    await expect(new EventManagementService(prisma).addStaff(admin, 3n, { userId: '5', role: 'RECARGADOR' })).rejects.toThrow('no tiene ese rol operativo');
  });

  it('busca por datos personales y filtra los roles de personal QPass', async () => {
    const prisma: any = { events: { findUnique: jest.fn().mockResolvedValue({ id: 3n }) }, users: { findMany: jest.fn().mockResolvedValue([{ id: 5n, first_name: 'María', last_name: 'Pérez', email: 'maria@qpass.dev', document_number: '123', media_assets_users_profile_photo_asset_idTomedia_assets: null, event_assignments: [{ event_id: 2n, role: 'RECARGADOR', scope: null }] }]) } };
    const result = await new EventManagementService(prisma).staffCandidates(admin, 3n, 'maria', 'RECARGADOR', 'available') as any[];
    expect(result).toHaveLength(1);
    expect(result[0]).toMatchObject({ role: 'RECARGADOR', assigned: false });
    expect(prisma.users.findMany.mock.calls[0][0].where.event_assignments.some.role.in).not.toContain('HELPER');
    expect(prisma.users.findMany.mock.calls[0][0].where.OR[2].email.contains).toBe('maria');
  });
});
