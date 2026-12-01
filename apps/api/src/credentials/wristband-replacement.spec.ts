import { CredentialsService } from './credentials.service';

describe('wristband replacement', () => {
  it('invalidates the old QR and keeps a replacement link in credential history', async () => {
    const previous = { id: 11n, event_id: 3n, type: 'PHYSICAL', status: 'ACTIVO', ticket_id: 9n };
    const next = { id: 12n, event_id: 3n, type: 'PHYSICAL', status: 'DISPONIBLE', ticket_id: null, public_code: 'E3-00002' };
    const tx: any = {
      $queryRaw: jest.fn(),
      tickets: { findFirst: jest.fn().mockResolvedValue({ id: 9n, beneficiary_user_id: 5n }) },
      access_credentials: {
        findUnique: jest.fn().mockResolvedValue(next),
        findFirst: jest.fn().mockResolvedValue(previous),
        update: jest.fn(async ({ where, data }) => ({ ...next, id: where.id, ...data })),
      },
      credential_assignments: { create: jest.fn() },
    };
    const prisma: any = { $transaction: (operation: (client: any) => Promise<unknown>) => operation(tx) };
    const service = new CredentialsService(prisma);

    const result = await service.assign({ user: { id: '1', globalRole: 'ADMIN' } }, 3n, 9n, 'a'.repeat(43), 'Manilla extraviada');

    expect(result).toEqual(expect.objectContaining({ publicCode: 'E3-00002', replaced: true }));
    expect(tx.access_credentials.update).toHaveBeenNthCalledWith(1, { where: { id: 11n }, data: { status: 'INVALIDADO' } });
    expect(tx.access_credentials.update).toHaveBeenNthCalledWith(2, { where: { id: 12n }, data: { ticket_id: 9n, status: 'ACTIVO' } });
    expect(tx.credential_assignments.create).toHaveBeenCalledWith({ data: expect.objectContaining({ previous_credential_id: 11n, credential_id: 12n, reason: 'Manilla extraviada' }) });
  });
});
