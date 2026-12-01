import { createHash } from 'node:crypto';
import * as argon2 from 'argon2';
import { AuthService } from './auth.service';

describe('password recovery', () => {
  const user = { id: 5n, email: 'ana@example.com' };

  function setup() {
    const tx = {
      $queryRaw: jest.fn(),
      users: { update: jest.fn().mockResolvedValue({}) },
      password_reset_tokens: { updateMany: jest.fn().mockResolvedValue({ count: 1 }) },
    };
    const prisma = {
      users: { findFirst: jest.fn().mockResolvedValue(user) },
      password_reset_tokens: { create: jest.fn().mockResolvedValue({}) },
      $transaction: jest.fn(async (callback: (transaction: typeof tx) => unknown) => callback(tx)),
    };
    const mail = { sendPasswordReset: jest.fn().mockResolvedValue(undefined) };
    const service = new AuthService(prisma as never, {} as never, {} as never, mail as never);
    return { service, prisma, tx, mail };
  }

  it('stores only a token hash and sends the recovery link through the mail provider', async () => {
    const { service, prisma, mail } = setup();

    const result = await service.forgotPassword({ email: ' ANA@example.com ' } as never);

    const sentToken = mail.sendPasswordReset.mock.calls[0][1] as string;
    expect(result.message).toContain('Si el correo está registrado');
    expect(sentToken).toMatch(/^[a-f0-9]{64}$/);
    expect(prisma.password_reset_tokens.create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        user_id: user.id,
        token_hash: createHash('sha256').update(sentToken).digest('hex'),
        expires_at: expect.any(Date),
      }),
    });
    expect(mail.sendPasswordReset).toHaveBeenCalledWith(user.email, sentToken);
  });

  it('accepts a valid token once and updates the password hash', async () => {
    const { service, tx } = setup();
    const token = 'bb'.repeat(32);
    tx.$queryRaw.mockResolvedValue([{ id: 11n, user_id: user.id, expires_at: new Date(Date.now() + 60_000), used_at: null }]);

    await expect(service.resetPassword({ token, password: 'NewSecret123', confirmPassword: 'NewSecret123' } as never))
      .resolves.toEqual({ message: 'Contraseña actualizada correctamente.' });

    const update = tx.users.update.mock.calls[0][0];
    expect(update.where.id).toBe(user.id);
    expect(await argon2.verify(update.data.password_hash, 'NewSecret123')).toBe(true);
    expect(tx.password_reset_tokens.updateMany).toHaveBeenCalledWith({
      where: { id: 11n, used_at: null },
      data: { used_at: expect.any(Date) },
    });
  });
});
