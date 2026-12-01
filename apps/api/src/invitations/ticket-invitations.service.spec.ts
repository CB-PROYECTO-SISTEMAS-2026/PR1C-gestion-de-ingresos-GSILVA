import { ForbiddenException, ConflictException } from '@nestjs/common';
import { createHash } from 'node:crypto';
import { TicketInvitationsService } from './ticket-invitations.service';

describe('TicketInvitationsService', () => {
  const token = 'a'.repeat(64);
  const hash = createHash('sha256').update(token).digest('hex');
  const invitation = { id: 1n, email: 'guest@example.com', status: 'PENDIENTE', expires_at: new Date(Date.now() + 86_400_000), ticket_id: 2n };
  function setup() {
    const tx: any = {
      invitations: { findUnique: jest.fn().mockResolvedValue(invitation), updateMany: jest.fn().mockResolvedValue({ count: 1 }) },
      tickets: { updateMany: jest.fn().mockResolvedValue({ count: 1 }) },
      $queryRaw: jest.fn().mockResolvedValue([]),
    };
    const prisma: any = { invitations: { findUnique: jest.fn().mockResolvedValue({ ...invitation, tickets: { beneficiary_name: 'Guest', ticket_types: { name: 'VIP' }, events: { id: 3n, name: 'Neon Pulse' } } }) }, $transaction: jest.fn((callback) => callback(tx)) };
    return { tx, prisma, service: new TicketInvitationsService(prisma) };
  }

  it('previews the event and beneficiary for the invited email', async () => {
    const { service, prisma } = setup();
    await expect(service.preview(token)).resolves.toMatchObject({ email: 'guest@example.com', state: 'PENDIENTE', ticketType: 'VIP', event: { name: 'Neon Pulse' } });
    expect(prisma.invitations.findUnique).toHaveBeenCalledWith(expect.objectContaining({ where: { token: hash } }));
  });

  it('claims the entry only for the invited email', async () => {
    const { service, tx } = setup();
    await expect(service.accept({ id: '9', email: 'guest@example.com' }, token)).resolves.toMatchObject({ message: expect.stringContaining('vinculada') });
    expect(tx.tickets.updateMany).toHaveBeenCalledWith(expect.objectContaining({ where: expect.objectContaining({ id: 2n, beneficiary_email: { equals: 'guest@example.com', mode: 'insensitive' } }), data: expect.objectContaining({ beneficiary_user_id: 9n }) }));
  });

  it('rejects a different account from claiming the ticket', async () => {
    const { service, tx } = setup();
    await expect(service.accept({ id: '8', email: 'other@example.com' }, token)).rejects.toBeInstanceOf(ForbiddenException);
    expect(tx.tickets.updateMany).not.toHaveBeenCalled();
  });

  it('rejects an already used invitation', async () => {
    const { service, tx } = setup();
    tx.invitations.findUnique.mockResolvedValue({ ...invitation, status: 'ACEPTADA' });
    await expect(service.accept({ id: '9', email: 'guest@example.com' }, token)).rejects.toBeInstanceOf(ConflictException);
  });
});
