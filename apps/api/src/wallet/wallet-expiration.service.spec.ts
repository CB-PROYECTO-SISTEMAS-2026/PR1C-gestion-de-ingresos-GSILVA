import { WalletExpirationService } from './wallet-expiration.service';

describe('WalletExpirationService', () => {
  it('expires each positive lot by origin event and records a linked ledger allocation', async () => {
    const due = [{ id: 7n, user_id: 2n, origin_event_id: 5n, remaining_amount: '18.50', end_at: new Date('2026-01-01T00:00:00Z') }];
    const tx = {
      $queryRaw: jest.fn().mockResolvedValue(due),
      wallet_lots: { update: jest.fn().mockResolvedValue({}) },
      wallet_transactions: { create: jest.fn().mockResolvedValue({ id: 41n }) },
      transaction_allocations: { create: jest.fn().mockResolvedValue({}) },
    };
    const prisma = { $transaction: jest.fn((callback: any) => callback(tx)) } as any;
    const service = new WalletExpirationService(prisma);

    await expect(service.expireDueLots(new Date('2026-02-01T00:00:00Z'))).resolves.toBe(1);
    expect(tx.wallet_lots.update).toHaveBeenCalledWith({ where: { id: 7n }, data: { remaining_amount: '0.00', expires_at: new Date('2026-01-31T00:00:00.000Z') } });
    expect(tx.wallet_transactions.create).toHaveBeenCalledWith({ data: expect.objectContaining({ user_id: 2n, event_id: 5n, type: 'EXPIRACION', amount: '-18.50' }) });
    expect(tx.transaction_allocations.create).toHaveBeenCalledWith({ data: { transaction_id: 41n, lot_id: 7n, amount: '18.50' } });
  });

  it('does not change anything when no event-origin lots are due', async () => {
    const tx = { $queryRaw: jest.fn().mockResolvedValue([]), wallet_lots: { update: jest.fn() }, wallet_transactions: { create: jest.fn() }, transaction_allocations: { create: jest.fn() } };
    const service = new WalletExpirationService({ $transaction: (callback: any) => callback(tx) } as any);
    await expect(service.expireDueLots(new Date('2026-02-01T00:00:00Z'))).resolves.toBe(0);
    expect(tx.wallet_lots.update).not.toHaveBeenCalled();
    expect(tx.wallet_transactions.create).not.toHaveBeenCalled();
  });
});
