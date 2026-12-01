import { ConflictException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { isSupportedImage } from '../storage/file-options';
import { StorageService } from '../storage/storage.service';

@Injectable()
export class PaymentReceiptService {
  constructor(private readonly prisma: PrismaService, private readonly storage: StorageService) {}

  async submit(userId: bigint, orderId: bigint, file: Express.Multer.File) {
    if (!file || !isSupportedImage(file)) throw new ConflictException('El comprobante debe ser una imagen JPEG, PNG o WEBP válida.');
    const order = await this.prisma.orders.findUnique({ where: { id: orderId }, select: { id: true, buyer_user_id: true, status: true, reservation_expires_at: true } });
    if (!order) throw new NotFoundException('Orden no encontrada.');
    if (order.buyer_user_id !== userId) throw new ForbiddenException('No puedes adjuntar comprobantes a una orden ajena.');
    if (order.status !== 'ESPERANDO_PAGO' || (order.reservation_expires_at && order.reservation_expires_at <= new Date())) throw new ConflictException('La reserva venció o esta orden ya no espera un comprobante.');
    const uploaded = await this.storage.uploadReceipt(file);
    try {
      const receipt = await this.prisma.$transaction(async (tx) => {
        const current = await tx.orders.findUnique({ where: { id: orderId }, select: { buyer_user_id: true, status: true, reservation_expires_at: true } });
        if (!current || current.buyer_user_id !== userId) throw new NotFoundException('Orden no encontrada.');
        if (current.status !== 'ESPERANDO_PAGO' || (current.reservation_expires_at && current.reservation_expires_at <= new Date())) throw new ConflictException('La reserva venció o esta orden ya no espera un comprobante.');
        const asset = await tx.media_assets.create({ data: { provider: uploaded.provider, public_id: uploaded.publicId, url: uploaded.secureUrl, mime_type: uploaded.mimeType, size_bytes: BigInt(uploaded.bytes), original_filename: uploaded.originalFilename, width: uploaded.width, height: uploaded.height, resource_type: 'image' } });
        const saved = await tx.payment_receipts.create({ data: { order_id: orderId, asset_id: asset.id }, select: { id: true, created_at: true } });
        await tx.orders.update({ where: { id: orderId }, data: { status: 'COMPROBANTE_ENVIADO', updated_at: new Date() } });
        return saved;
      });
      return { receiptId: receipt.id.toString(), createdAt: receipt.created_at, status: 'COMPROBANTE_ENVIADO', message: 'Comprobante guardado en Cloudinary y enviado para revisión.' };
    } catch (error) {
      await this.storage.remove(uploaded.publicId, 'authenticated').catch(() => undefined);
      throw error;
    }
  }
}
