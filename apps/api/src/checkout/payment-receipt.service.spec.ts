import { ConflictException, ForbiddenException } from '@nestjs/common';
import { PaymentReceiptService } from './payment-receipt.service';

describe('PaymentReceiptService', () => {
  const order = { id: 7n, buyer_user_id: 3n, status: 'ESPERANDO_PAGO', reservation_expires_at: new Date(Date.now() + 60_000) };
  const file: any = { buffer: Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), mimetype: 'image/png', originalname: 'receipt.png' };
  function setup() {
    const tx: any = {
      orders: { findUnique: jest.fn().mockResolvedValue(order), update: jest.fn().mockResolvedValue({}) },
      media_assets: { create: jest.fn().mockResolvedValue({ id: 5n }) },
      payment_receipts: { create: jest.fn().mockResolvedValue({ id: 9n, created_at: new Date() }) },
    };
    const prisma: any = { orders: { findUnique: jest.fn().mockResolvedValue(order) }, $transaction: jest.fn((callback) => callback(tx)) };
    const storage: any = { uploadReceipt: jest.fn().mockResolvedValue({ provider: 'CLOUDINARY', publicId: 'receipts/9', secureUrl: 'https://cloudinary.example/9', mimeType: file.mimetype, bytes: 8, originalFilename: file.originalname }), remove: jest.fn() };
    return { prisma, tx, storage, service: new PaymentReceiptService(prisma, storage) };
  }

  it('stores the receipt in Cloudinary and moves the order to review', async () => {
    const { service, tx, storage } = setup();
    await expect(service.submit(3n, 7n, file)).resolves.toMatchObject({ receiptId: '9', status: 'COMPROBANTE_ENVIADO' });
    expect(storage.uploadReceipt).toHaveBeenCalledWith(file);
    expect(tx.media_assets.create).toHaveBeenCalledWith({ data: expect.objectContaining({ provider: 'CLOUDINARY', public_id: 'receipts/9' }) });
    expect(tx.payment_receipts.create).toHaveBeenCalledWith({ data: { order_id: 7n, asset_id: 5n }, select: { id: true, created_at: true } });
    expect(tx.orders.update).toHaveBeenCalledWith({ where: { id: 7n }, data: expect.objectContaining({ status: 'COMPROBANTE_ENVIADO' }) });
  });

  it('rejects another buyer from uploading a receipt', async () => {
    const { service, storage } = setup();
    await expect(service.submit(4n, 7n, file)).rejects.toBeInstanceOf(ForbiddenException);
    expect(storage.uploadReceipt).not.toHaveBeenCalled();
  });

  it('rejects uploads after the hold expires', async () => {
    const { service, prisma, storage } = setup();
    prisma.orders.findUnique.mockResolvedValue({ ...order, reservation_expires_at: new Date(Date.now() - 1000) });
    await expect(service.submit(3n, 7n, file)).rejects.toBeInstanceOf(ConflictException);
    expect(storage.uploadReceipt).not.toHaveBeenCalled();
  });
});
