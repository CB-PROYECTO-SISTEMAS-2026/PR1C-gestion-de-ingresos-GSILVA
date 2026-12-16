import { SupportService } from '../src/support/support.service';

const attendee = { user: { id: '5', globalRole: 'USER' } };
const another = { user: { id: '6', globalRole: 'USER' } };
const admin = { user: { id: '1', globalRole: 'ADMIN' } };

describe('soporte de usuarios', () => {
  const row = { id: 31n, code: 'SUP-000031', user_id: 5n, category: 'WALLET', subject: 'Saldo incorrecto', status: 'OPEN', event_id: 7n, users: { email: 'ana@qpass.test', first_name: 'Ana' } };
  function fixture() {
    const prisma: any = {
      $queryRaw: jest.fn().mockResolvedValue([{ id: 31n }]),
      events: { findUnique: jest.fn().mockResolvedValue({ id: 7n }) },
      support_tickets: {
        create: jest.fn().mockImplementation(async ({ data }: any) => ({ ...data, id: 31n })),
        findMany: jest.fn().mockResolvedValue([row]),
        findUnique: jest.fn().mockResolvedValue(row),
        update: jest.fn().mockImplementation(async ({ data }: any) => ({ ...row, ...data })),
      },
      audit_logs: { create: jest.fn() },
    };
    prisma.$transaction = jest.fn(async (action: any) => action(prisma));
    return { service: new SupportService(prisma, { sendSafely: jest.fn(), sendSupportUpdate: jest.fn() } as any), prisma };
  }

  it('crea un código único sin alterar la billetera', async () => {
    const { service, prisma } = fixture();
    const result = await service.create(attendee, { category: 'WALLET', subject: 'Saldo incorrecto', description: 'Mi saldo no coincide con mi recarga', eventId: '7' }) as any;
    expect(result.code).toBe('SUP-000031');
    expect(prisma.support_tickets.create.mock.calls[0][0].data).toMatchObject({ user_id: 5n, event_id: 7n });
    expect(prisma.wallet_transactions).toBeUndefined();
  });

  it('solo deja leer al dueño o al administrador', async () => {
    const { service, prisma } = fixture();
    await service.mine(attendee);
    expect(prisma.support_tickets.findMany.mock.calls[0][0].where).toEqual({ user_id: 5n });
    await expect(service.one(another, 31n)).rejects.toThrow('No puedes ver');
    expect((await service.one(admin, 31n) as any).code).toBe('SUP-000031');
  });

  it('solo administración filtra y resuelve casos', async () => {
    const { service, prisma } = fixture();
    await expect(service.list(attendee)).rejects.toThrow('administración');
    await expect(service.update(attendee, 31n, { status: 'RESOLVED' })).rejects.toThrow('administración');
    await service.list(admin, 'OPEN', 'WALLET', 7n);
    expect(prisma.support_tickets.findMany.mock.calls[0][0].where).toEqual({ status: 'OPEN', category: 'WALLET', event_id: 7n });
    const resolved = await service.update(admin, 31n, { status: 'RESOLVED', adminNote: 'Revisado' }) as any;
    expect(resolved.resolved_by).toBe('1');
    expect(resolved.resolved_at).toBeTruthy();
  });
});
