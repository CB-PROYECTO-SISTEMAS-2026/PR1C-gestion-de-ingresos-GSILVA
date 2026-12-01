import { BadRequestException } from '@nestjs/common';
import { createHash } from 'node:crypto';
import { AuthService } from '../src/auth/auth.service';

describe('AuthService claimInvitation', () => {
  const rawToken = 'guest-invitation-token';
  const tokenHash = createHash('sha256').update(rawToken).digest('hex');
  const invitation = { id: 7n, ticket_id: 11n, email: 'guest@example.com', token: tokenHash, status: 'PENDIENTE', expires_at: new Date(Date.now() + 60_000), tickets: {} };
  const build = (email = invitation.email) => {
    const tx = { invitations: { updateMany: jest.fn().mockResolvedValue({ count: 1 }) }, tickets: { update: jest.fn().mockResolvedValue({}) } };
    const prisma = { invitations: { findUnique: jest.fn().mockResolvedValue(invitation) }, $transaction: jest.fn((fn: (tx: any) => unknown) => fn(tx)) };
    return { service: new AuthService(prisma as never, {} as never, {} as never, {} as never), prisma, tx, email };
  };
  it('claims a pending invitation for its matching account and links its ticket', async () => {
    const { service, prisma, tx } = build();
    await expect(service.claimInvitation(22n, invitation.email, rawToken)).resolves.toMatchObject({ ticketId: '11' });
    expect(prisma.invitations.findUnique).toHaveBeenCalledWith({ where: { token: tokenHash }, include: { tickets: true } });
    expect(tx.tickets.update).toHaveBeenCalledWith({ where: { id: 11n }, data: { beneficiary_user_id: 22n, beneficiary_email: invitation.email } });
  });
  it('rejects a different email without claiming the invitation', async () => {
    const { service, prisma } = build();
    await expect(service.claimInvitation(22n, 'other@example.com', rawToken)).rejects.toBeInstanceOf(BadRequestException);
    expect(prisma.$transaction).not.toHaveBeenCalled();
  });
});
