import { createHash } from 'node:crypto';
import { AuthService } from '../src/auth/auth.service';

const dto = { token: 'one-time-token', password: 'NuevaClave123!', confirmPassword: 'NuevaClave123!' };

describe('QA-05: recuperación de contraseña atómica', () => {
  function fixture(expiresAt = new Date(Date.now() + 60_000), usedAt: Date | null = null) {
    const record = { id: 8n, user_id: 3n, token_hash: createHash('sha256').update(dto.token).digest('hex'), expires_at: expiresAt, used_at: usedAt };
    let passwordHash: string | null = null;
    const tx: any = {
      password_reset_tokens: { updateMany: jest.fn(async ({ where, data }) => {
        // Invalidación de los demás enlaces pendientes del usuario (no afecta al consumido).
        if (where.user_id) return { count: 0 };
        if (record.used_at || record.expires_at <= where.expires_at.gt || record.token_hash !== where.token_hash) return { count: 0 };
        record.used_at = data.used_at; return { count: 1 };
      }) },
      users: { update: jest.fn(async ({ data }) => { passwordHash = data.password_hash; return {}; }) },
    };
    let tail = Promise.resolve();
    const prisma: any = {
      password_reset_tokens: { findUnique: jest.fn(async ({ where }) => where.token_hash === record.token_hash ? { ...record } : null) },
      $transaction: jest.fn(async (action: (value: any) => Promise<unknown>) => {
        let release!: () => void;
        const next = new Promise<void>(resolve => { release = resolve; });
        const previous = tail; tail = next; await previous;
        try { return await action(tx); } finally { release(); }
      }),
    };
    return { service: new AuthService(prisma, {} as any, {} as any, {} as any, {} as any), tx, record, getPasswordHash: () => passwordHash };
  }

  it('dos solicitudes simultáneas con el mismo token dejan un éxito y un rechazo', async () => {
    const { service, tx, getPasswordHash } = fixture();
    const settled = await Promise.allSettled([service.resetPassword(dto), service.resetPassword(dto)]);
    expect(settled.filter(row => row.status === 'fulfilled')).toHaveLength(1);
    expect(settled.filter(row => row.status === 'rejected')).toHaveLength(1);
    expect(tx.users.update).toHaveBeenCalledTimes(1);
    expect(getPasswordHash()).toBeTruthy();
  });

  it('rechaza token vencido, usado e inválido sin cambiar la contraseña', async () => {
    const expired = fixture(new Date(Date.now() - 1000));
    await expect(expired.service.resetPassword(dto)).rejects.toThrow('venció');
    const used = fixture(new Date(Date.now() + 60_000), new Date());
    await expect(used.service.resetPassword(dto)).rejects.toThrow('utilizado');
    const invalid = fixture();
    await expect(invalid.service.resetPassword({ ...dto, token: 'invalid' })).rejects.toThrow('no es válido');
    expect(expired.tx.users.update).not.toHaveBeenCalled();
    expect(used.tx.users.update).not.toHaveBeenCalled();
    expect(invalid.tx.users.update).not.toHaveBeenCalled();
  });
});
