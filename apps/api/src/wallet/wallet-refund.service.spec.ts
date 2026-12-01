import { BadRequestException, ConflictException } from '@nestjs/common';
import { WalletRefundService } from './wallet-refund.service';

describe('WalletRefundService.reverse', () => {
  const session = { user: { id: '8' }, currentAssignment: { id: '21', role: 'REFUND_OPERATOR', events: { id: '4' } } };
  const lot = { id: 12n, remaining_amount: '0.00' };
  const original = { id: 31n, user_id: 17n, operator_id: 8n, type: 'DEVOLUCION', amount: '-25.00', status: 'CONFIRMADA', created_at: new Date(), transaction_allocations: [{ amount: '25.00', wallet_lots: lot }] };
  const refund = { event_id: 4n, user_id: 17n, wallet_transactions: original };
  let tx: any;
  let prisma: any;
  let service: WalletRefundService;

  beforeEach(() => {
    tx = {
      $queryRaw: jest.fn(),
      refunds: { findFirst: jest.fn().mockResolvedValue(refund) },
      wallet_transactions: { findFirst: jest.fn().mockResolvedValue(null), create: jest.fn().mockResolvedValue({ id: 32n, status: 'CONFIRMADA' }), update: jest.fn().mockResolvedValue({}) },
      wallet_lots: { update: jest.fn().mockResolvedValue({}) },
      audit_logs: { create: jest.fn().mockResolvedValue({}) },
    };
    prisma = { event_assignments: { findFirst: jest.fn().mockResolvedValue({ id: 21n, event_id: 4n }) }, $transaction: jest.fn((callback: any) => callback(tx)) };
    service = new WalletRefundService(prisma);
  });

  it('restores the event lot and records a linked reversal for the same operator', async () => {
    const result = await service.reverse(session, 31n, true);
    expect(result).toMatchObject({ amount: '25.00', relatedTransactionId: '31', status: 'CONFIRMADA', balanceRestored: true });
    expect(tx.wallet_lots.update).toHaveBeenCalledWith({ where: { id: 12n }, data: { remaining_amount: '25.00' } });
    expect(tx.wallet_transactions.create).toHaveBeenCalledWith({ data: expect.objectContaining({ type: 'REVERSION', related_transaction_id: 31n, amount: '25.00', event_id: 4n }) });
    expect(tx.wallet_transactions.update).toHaveBeenCalledWith({ where: { id: 31n }, data: { status: 'REVERTIDA' } });
    expect(tx.audit_logs.create).toHaveBeenCalledWith({ data: expect.objectContaining({ action_type: 'WALLET_REFUND_REVERSAL', result: 'CONFIRMADO', event_id: 4n }) });
  });

  it('requires confirmation that cash was recovered', async () => {
    await expect(service.reverse(session, 31n, false)).rejects.toBeInstanceOf(BadRequestException);
    expect(prisma.$transaction).not.toHaveBeenCalled();
  });

  it('rejects a refund after the 30 second window', async () => {
    original.created_at = new Date(Date.now() - 30_001);
    await expect(service.reverse(session, 31n, true)).rejects.toBeInstanceOf(ConflictException);
    original.created_at = new Date();
  });
});
