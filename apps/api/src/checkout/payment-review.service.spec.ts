import { BadRequestException, ConflictException, ForbiddenException } from '@nestjs/common';
import { PaymentReviewService } from './payment-review.service';

describe('PaymentReviewService', () => {
  function setup() {
    const tx: any = { orders: { findUnique: jest.fn().mockResolvedValue({ id: 4n, status: 'COMPROBANTE_ENVIADO' }), update: jest.fn() }, payment_receipts: { findFirst: jest.fn().mockResolvedValue({ id: 8n }), update: jest.fn() }, tickets: { updateMany: jest.fn() }, $queryRaw: jest.fn() };
    const prisma: any = { $transaction: jest.fn((callback) => callback(tx)), orders: { findMany: jest.fn().mockResolvedValue([]) } };
    const storage: any = { receiptUrl: jest.fn().mockReturnValue('https://cloudinary.example/private') };
    return { tx, prisma, storage, service: new PaymentReviewService(prisma, storage) };
  }
  const admin = { user: { id: '10', globalRole: 'ADMIN' } };

  it('only lists payments for an administrator', async () => {
    const { service, prisma } = setup();
    await expect(service.list({ user: { globalRole: 'USER' } })).rejects.toBeInstanceOf(ForbiddenException);
    await service.list(admin);
    expect(prisma.orders.findMany).toHaveBeenCalledWith(expect.objectContaining({ where: { status: 'COMPROBANTE_ENVIADO' } }));
  });
  it('approves payment, marks tickets valid and records the reviewer', async () => {
    const { service, tx } = setup();
    await expect(service.review(admin, 4n, { approved: true })).resolves.toMatchObject({ status: 'APROBADA' });
    expect(tx.payment_receipts.update).toHaveBeenCalledWith(expect.objectContaining({ where: { id: 8n }, data: expect.objectContaining({ approved: true, reviewed_by: 10n }) }));
    expect(tx.orders.update).toHaveBeenCalledWith(expect.objectContaining({ where: { id: 4n }, data: expect.objectContaining({ status: 'APROBADA' }) }));
    expect(tx.tickets.updateMany).toHaveBeenCalledWith(expect.objectContaining({ where: { order_id: 4n, status: 'PENDIENTE' }, data: expect.objectContaining({ status: 'VALIDA' }) }));
  });
  it('requires a reason to reject and cancels its pending tickets', async () => {
    const { service, tx } = setup();
    await expect(service.review(admin, 4n, { approved: false })).rejects.toBeInstanceOf(BadRequestException);
    await service.review(admin, 4n, { approved: false, rejectionReason: 'Monto no coincide' });
    expect(tx.payment_receipts.update).toHaveBeenCalledWith(expect.objectContaining({ data: expect.objectContaining({ approved: false, rejection_reason: 'Monto no coincide' }) }));
    expect(tx.tickets.updateMany).toHaveBeenCalledWith(expect.objectContaining({ data: expect.objectContaining({ status: 'CANCELADA' }) }));
  });
  it('rejects reviewing orders outside the receipt-sent state', async () => {
    const { service, tx } = setup();
    tx.orders.findUnique.mockResolvedValue({ id: 4n, status: 'APROBADA' });
    await expect(service.review(admin, 4n, { approved: true })).rejects.toBeInstanceOf(ConflictException);
  });
});
