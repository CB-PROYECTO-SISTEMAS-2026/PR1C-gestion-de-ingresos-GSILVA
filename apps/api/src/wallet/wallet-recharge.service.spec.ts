import { WalletRechargeService } from './wallet-recharge.service';

describe('WalletRechargeService', () => {
  let tx: any;
  let service: WalletRechargeService;
  const credential = { id: 3n, tickets: { id: 4n, event_id: 9n, status: 'APROBADO', beneficiary_user_id: 20n, users: { id: 20n, first_name: 'Ana', last_name: 'Rojas' } } };
  beforeEach(() => {
    tx = {
      event_assignments: { findFirst: jest.fn().mockResolvedValue({ id: 2n }) },
      access_credentials: { findFirst: jest.fn().mockResolvedValue(credential) },
      $queryRaw: jest.fn(),
      wallet_transactions: { findFirst: jest.fn().mockResolvedValue(null), create: jest.fn().mockResolvedValue({ id: 10n }) },
      wallet_lots: { create: jest.fn().mockResolvedValue({ id: 11n }) },
      transaction_allocations: { create: jest.fn() },
      audit_logs: { create: jest.fn() },
    };
    service = new WalletRechargeService({ $transaction: jest.fn((callback: any) => callback(tx)) } as any);
  });

  it('credits the scanned ticket beneficiary atomically and records the ledger allocation', async () => {
    const result = await service.recharge({ user: { id: '5' } }, 9n, { token: 'qr-token', amount: '100', requestId: '123e4567-e89b-42d3-a456-426614174000' });
    expect(tx.wallet_lots.create).toHaveBeenCalledWith({ data: expect.objectContaining({ user_id: 20n, origin_event_id: 9n, original_amount: '100.00', remaining_amount: '100.00' }) });
    expect(tx.wallet_transactions.create).toHaveBeenCalledWith({ data: expect.objectContaining({ type: 'RECARGA', amount: '100.00', operator_id: 5n, status: 'CONFIRMADA' }) });
    expect(tx.transaction_allocations.create).toHaveBeenCalledWith({ data: { transaction_id: 10n, lot_id: 11n, amount: '100.00' } });
    expect(tx.audit_logs.create).toHaveBeenCalledWith({ data: expect.objectContaining({ action_type: 'WALLET_RECHARGE', result: 'CONFIRMADO', event_id: 9n }) });
    expect(result.duplicate).toBe(false);
  });

  it('uses the request identifier to avoid crediting a duplicate scanner submission', async () => {
    tx.wallet_transactions.findFirst.mockResolvedValue({ id: 10n });
    const result = await service.recharge({ user: { id: '5' } }, 9n, { token: 'qr-token', amount: '50', requestId: '123e4567-e89b-42d3-a456-426614174000' });
    expect(result.duplicate).toBe(true);
    expect(tx.wallet_lots.create).not.toHaveBeenCalled();
  });
});
