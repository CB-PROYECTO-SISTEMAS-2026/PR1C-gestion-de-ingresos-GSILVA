import { ConflictException } from '@nestjs/common';
import { WalletReversalService } from './wallet-reversal.service';

describe('WalletReversalService', () => {
  let tx: any;
  let service: WalletReversalService;
  let original: any;
  beforeEach(() => {
    original = { id: 8n, user_id: 20n, amount: '50.00', status: 'CONFIRMADA', created_at: new Date(), transaction_allocations: [{ amount: '50.00', lot_id: 2n, wallet_lots: { id: 2n, remaining_amount: '50.00' } }] };
    tx = {
      event_assignments: { findFirst: jest.fn().mockResolvedValue({ id: 3n }) },
      wallet_transactions: { findFirst: jest.fn().mockResolvedValueOnce(original).mockResolvedValue(null), create: jest.fn().mockResolvedValue({ id: 9n }), update: jest.fn() },
      $queryRaw: jest.fn(), wallet_lots: { update: jest.fn() }, transaction_allocations: { create: jest.fn() },
    };
    service = new WalletReversalService({ event_assignments: tx.event_assignments, $transaction: jest.fn((callback: any) => callback(tx)) } as any);
  });

  it('creates a linked negative ledger entry, keeps the original and restores its lot', async () => {
    const result = await service.reverse({ user: { id: '5' } }, 4n, 8n);
    expect(tx.wallet_transactions.create).toHaveBeenCalledWith({ data: expect.objectContaining({ type: 'REVERSION', amount: '-50.00', related_transaction_id: 8n }) });
    expect(tx.wallet_transactions.update).toHaveBeenCalledWith({ where: { id: 8n }, data: { status: 'REVERTIDA' } });
    expect(tx.wallet_lots.update).toHaveBeenCalledWith({ where: { id: 2n }, data: { remaining_amount: '0.00' } });
    expect(result.status).toBe('REVERTIDA');
  });

  it('rejects reversal after the 30-second window', async () => {
    original.created_at = new Date(Date.now() - 31_000);
    await expect(service.reverse({ user: { id: '5' } }, 4n, 8n)).rejects.toBeInstanceOf(ConflictException);
  });

  it('rejects reversal if the credited lot has already been spent', async () => {
    original.transaction_allocations[0].wallet_lots.remaining_amount = '25.00';
    await expect(service.reverse({ user: { id: '5' } }, 4n, 8n)).rejects.toBeInstanceOf(ConflictException);
    expect(tx.wallet_transactions.create).not.toHaveBeenCalled();
  });
});
