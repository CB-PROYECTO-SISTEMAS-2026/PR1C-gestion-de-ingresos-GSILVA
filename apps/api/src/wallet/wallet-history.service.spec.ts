import { WalletHistoryService } from './wallet-history.service';

describe('WalletHistoryService', () => {
  const prisma = { wallet_lots: { findMany: jest.fn() }, wallet_transactions: { findMany: jest.fn() } } as any;
  const service = new WalletHistoryService(prisma);
  beforeEach(() => jest.clearAllMocks());

  it('requires an authenticated user', async () => {
    await expect(service.mine({})).rejects.toThrow('Inicia sesión');
  });

  it('returns own available balance and newest-first transaction history with event context', async () => {
    prisma.wallet_lots.findMany.mockResolvedValue([
      { remaining_amount: '30.00', expires_at: null },
      { remaining_amount: '9.00', expires_at: new Date('2020-01-01') },
    ]);
    prisma.wallet_transactions.findMany.mockResolvedValue([{
      id: 12n, type: 'RECARGA', amount: '39.00', status: 'CONFIRMADA', reason: 'Compra', created_at: new Date('2026-01-01'),
      events: { id: 5n, name: 'Festival UMA' },
      transaction_allocations: [{ amount: '39.00', wallet_lots: { origin_event_id: 5n, events: { id: 5n, name: 'Festival UMA' } } }],
    }]);

    const result = await service.mine({ user: { id: '7' } });

    expect(prisma.wallet_lots.findMany).toHaveBeenCalledWith(expect.objectContaining({ where: { user_id: 7n } }));
    expect(prisma.wallet_transactions.findMany).toHaveBeenCalledWith(expect.objectContaining({ where: { user_id: 7n }, orderBy: [{ created_at: 'desc' }, { id: 'desc' }] }));
    expect(result.availableBalance).toBe('30.00');
    expect(result.history[0].event?.name).toBe('Festival UMA');
    expect(result.history[0].origins).toHaveLength(1);
  });
});

