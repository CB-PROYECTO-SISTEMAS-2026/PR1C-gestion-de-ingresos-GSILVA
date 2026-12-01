import { BadRequestException } from '@nestjs/common';
import { CheckoutService } from '../src/checkout/checkout.service';

describe('CheckoutService reservations', () => {
  const build = () => {
    const tx = { orders: { updateMany: jest.fn().mockResolvedValue({ count: 1 }) }, tickets: { updateMany: jest.fn().mockResolvedValue({ count: 1 }) } };
    const prisma = { $transaction: jest.fn((fn: (tx: any) => unknown) => fn(tx)) };
    const service = new CheckoutService(prisma as never, {} as never, {} as never, {} as never, {} as never);
    return { service, tx };
  };
  afterEach(() => { delete process.env.RESERVATION_MINUTES; });
  it('expires unpaid orders and cancels their pending tickets', async () => {
    const { service, tx } = build();
    await service.reconcileExpired();
    expect(tx.orders.updateMany).toHaveBeenCalledWith(expect.objectContaining({ where: expect.objectContaining({ status: 'ESPERANDO_PAGO' }), data: expect.objectContaining({ status: 'EXPIRADA' }) }));
    expect(tx.tickets.updateMany).toHaveBeenCalledWith(expect.objectContaining({ where: expect.objectContaining({ status: 'PENDIENTE' }), data: expect.objectContaining({ status: 'CANCELADA' }) }));
  });
  it('rejects a reservation interval outside supported bounds', () => {
    process.env.RESERVATION_MINUTES = '0';
    const { service } = build();
    expect(() => (service as any).holdMinutes()).toThrow(BadRequestException);
  });
});
