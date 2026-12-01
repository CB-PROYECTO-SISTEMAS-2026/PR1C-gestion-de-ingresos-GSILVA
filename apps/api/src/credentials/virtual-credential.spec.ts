import { createHash } from 'node:crypto';
import { CredentialsService } from './credentials.service';

describe('virtual ticket credentials', () => {
  it('issues an opaque token and only reveals it to the approved ticket beneficiary', async () => {
    const stored: any[] = [];
    const tx: any = { access_credentials: {
      findMany: jest.fn().mockResolvedValue([]),
      createMany: jest.fn(async ({ data }) => { stored.push(...data); return { count: data.length }; }),
    } };
    const prisma: any = {
      tickets: { findFirst: jest.fn().mockResolvedValue({ id: 10n, event_id: 3n }) },
      access_credentials: { findFirst: jest.fn(async () => stored[0]) },
    };
    const service = new CredentialsService(prisma);
    await service.issueVirtualForTickets(tx, [10n], 3n);

    expect(stored).toHaveLength(1);
    expect(stored[0]).toEqual(expect.objectContaining({ ticket_id: 10n, event_id: 3n, type: 'VIRTUAL', status: 'ACTIVO' }));
    const pass = await service.virtualFor(10n, 5n);
    expect(pass.publicCode).toBe('V-10');
    expect(pass.token).toMatch(/^[A-Za-z0-9_-]{40,60}$/);
    expect(createHash('sha256').update(pass.token).digest('hex')).toBe(stored[0].token_hash);

    prisma.tickets.findFirst.mockResolvedValue(null);
    await expect(service.virtualFor(10n, 6n)).rejects.toThrow('no disponible');
  });
});
