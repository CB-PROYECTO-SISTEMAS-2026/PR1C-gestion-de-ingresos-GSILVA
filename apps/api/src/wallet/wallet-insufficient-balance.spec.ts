import { ConflictException } from '@nestjs/common';
import { WalletLedgerService } from './wallet-ledger.service';

describe('S3-11 insufficient balance protection', () => {
  it('rejects the purchase before any debit, transaction, or sale-side allocation is written', async () => {
    const tx = {
      $queryRaw: jest.fn(),
      wallet_lots: {
        findMany: jest.fn().mockResolvedValue([{ id: 2n, remaining_amount: '5.00' }]),
        update: jest.fn(),
      },
      wallet_transactions: { create: jest.fn() },
      transaction_allocations: { createMany: jest.fn() },
    };
    const prisma = { $transaction: jest.fn((callback: (transaction: typeof tx) => unknown) => callback(tx)) };
    const ledger = new WalletLedgerService(prisma as any);

    await expect(ledger.debit({ userId: 7n, amount: 12, eventId: 3n, operatorId: 9n })).rejects.toBeInstanceOf(ConflictException);
    expect(tx.wallet_lots.update).not.toHaveBeenCalled();
    expect(tx.wallet_transactions.create).not.toHaveBeenCalled();
    expect(tx.transaction_allocations.createMany).not.toHaveBeenCalled();
  });
});
