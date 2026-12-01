import { ConflictException } from '@nestjs/common';
import { WalletLedgerService } from './wallet-ledger.service';

describe('WalletLedgerService', () => {
  let tx: any;
  let service: WalletLedgerService;
  beforeEach(() => {
    tx = {
      $queryRaw: jest.fn(),
      users: { findUnique: jest.fn().mockResolvedValue({ id: 7n }) },
      wallet_lots: {
        create: jest.fn().mockResolvedValue({ id: 2n, user_id: 7n, original_amount: '10.00', remaining_amount: '10.00' }),
        findMany: jest.fn().mockResolvedValue([{ id: 2n, remaining_amount: '4.00' }, { id: 3n, remaining_amount: '6.00' }]),
        update: jest.fn(),
      },
      wallet_transactions: { create: jest.fn().mockResolvedValue({ id: 9n, type: 'RECARGA', amount: '10.00' }) },
      transaction_allocations: { create: jest.fn(), createMany: jest.fn() },
    };
    service = new WalletLedgerService({ $transaction: jest.fn((fn: any) => fn(tx)) } as any);
    jest.clearAllMocks();
  });

  it('records a credit as a transaction, a wallet lot and an allocation in one transaction', async () => {
    await service.credit({ userId: 7n, amount: 10, type: 'RECARGA', eventId: 3n });
    expect(tx.wallet_lots.create).toHaveBeenCalledWith({ data: expect.objectContaining({ user_id: 7n, origin_event_id: 3n, original_amount: '10.00', remaining_amount: '10.00' }) });
    expect(tx.wallet_transactions.create).toHaveBeenCalledWith({ data: expect.objectContaining({ user_id: 7n, event_id: 3n, type: 'RECARGA', amount: '10.00', status: 'CONFIRMADA' }) });
    expect(tx.transaction_allocations.create).toHaveBeenCalledWith({ data: { transaction_id: 9n, lot_id: 2n, amount: '10.00' } });
  });

  it('debits the oldest eligible lots and persists each allocation', async () => {
    tx.wallet_transactions.create.mockResolvedValue({ id: 10n, type: 'COMPRA', amount: '-9.00' });
    await service.debit({ userId: 7n, amount: 9, eventId: 3n });
    expect(tx.$queryRaw).toHaveBeenCalled();
    expect(tx.wallet_lots.update).toHaveBeenNthCalledWith(1, { where: { id: 2n }, data: { remaining_amount: '0.00' } });
    expect(tx.wallet_lots.update).toHaveBeenNthCalledWith(2, { where: { id: 3n }, data: { remaining_amount: '1.00' } });
    expect(tx.transaction_allocations.createMany).toHaveBeenCalledWith({ data: [{ transaction_id: 10n, lot_id: 2n, amount: '4.00' }, { transaction_id: 10n, lot_id: 3n, amount: '5.00' }] });
  });

  it('rejects a debit atomically when the balance is insufficient', async () => {
    tx.wallet_lots.findMany.mockResolvedValue([{ id: 2n, remaining_amount: '2.00' }]);
    await expect(service.debit({ userId: 7n, amount: 3 })).rejects.toBeInstanceOf(ConflictException);
    expect(tx.wallet_transactions.create).not.toHaveBeenCalled();
    expect(tx.wallet_lots.update).not.toHaveBeenCalled();
  });

  it('records an administrative credit with actor, mandatory reason and ledger lot', async () => {
    await service.adjust({ userId: 7n, amount: 15, direction: 'CREDITO', operatorId: 2n, reason: 'Corrección autorizada' });
    expect(tx.wallet_transactions.create).toHaveBeenCalledWith({ data: expect.objectContaining({ user_id: 7n, type: 'AJUSTE', amount: '15.00', operator_id: 2n, reason: 'Corrección autorizada' }) });
    expect(tx.wallet_lots.create).toHaveBeenCalledWith({ data: expect.objectContaining({ user_id: 7n, original_amount: '15.00', remaining_amount: '15.00' }) });
    expect(tx.transaction_allocations.create).toHaveBeenCalled();
  });

  it('requires a reason for an administrative adjustment', async () => {
    await expect(service.adjust({ userId: 7n, amount: 15, direction: 'CREDITO', operatorId: 2n, reason: ' ' })).rejects.toThrow('motivo es obligatorio');
    expect(tx.wallet_transactions.create).not.toHaveBeenCalled();
  });
});
