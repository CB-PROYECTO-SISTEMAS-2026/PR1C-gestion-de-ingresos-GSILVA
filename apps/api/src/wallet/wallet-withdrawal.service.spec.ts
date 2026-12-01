import { ConflictException } from '@nestjs/common';
import { WalletWithdrawalService } from './wallet-withdrawal.service';

describe('WalletWithdrawalService', () => {
  it('creates a pending request for the event-origin balance without debiting it', async () => {
    const endAt = new Date(Date.now() - 60_000);
    const tx = {
      $queryRaw: jest.fn(), events: { findUnique: jest.fn().mockResolvedValue({ id: 4n, name: 'UMA', end_at: endAt }) },
      withdrawal_requests: { findFirst: jest.fn().mockResolvedValue(null), create: jest.fn().mockResolvedValue({ id: 9n, amount: '25.00', status: 'PENDIENTE' }) },
      wallet_lots: { findMany: jest.fn().mockResolvedValue([{ remaining_amount: '25.00' }]) }, audit_logs: { create: jest.fn() },
    };
    const prisma = { $transaction: jest.fn((callback: any) => callback(tx)) } as any;
    const service = new WalletWithdrawalService(prisma);
    const result: any = await service.request({ user: { id: '2' } }, 4n, 'EFECTIVO');
    expect(result).toMatchObject({ amount: '25.00', status: 'PENDIENTE', requiresManualReview: true, balanceDebited: false });
    expect(tx.withdrawal_requests.create).toHaveBeenCalledWith({ data: { user_id: 2n, event_id: 4n, amount: '25.00', method: 'EFECTIVO', status: 'PENDIENTE' } });
    expect(tx.audit_logs.create).toHaveBeenCalledWith({ data: expect.objectContaining({ action_type: 'WITHDRAWAL_REQUEST', event_id: 4n, result: 'PENDIENTE' }) });
    expect(tx.wallet_lots).not.toHaveProperty('update');
  });

  it('rejects a request while the event is still running', async () => {
    const tx = { $queryRaw: jest.fn(), events: { findUnique: jest.fn().mockResolvedValue({ id: 4n, name: 'UMA', end_at: new Date(Date.now() + 86400000) }) } };
    const service = new WalletWithdrawalService({ $transaction: (callback: any) => callback(tx) } as any);
    await expect(service.request({ user: { id: '2' } }, 4n, 'EFECTIVO')).rejects.toBeInstanceOf(ConflictException);
  });
});
