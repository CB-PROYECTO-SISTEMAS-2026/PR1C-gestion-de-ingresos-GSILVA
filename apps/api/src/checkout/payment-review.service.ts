import { BadRequestException, ConflictException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { StorageService } from '../storage/storage.service';
import { ReviewPaymentDto } from './payment-review.dto';

@Injectable()
export class PaymentReviewService {
  constructor(private readonly prisma: PrismaService, private readonly storage: StorageService) {}

  async list(session: any) {
    this.assertAdmin(session);
    const rows = await this.prisma.orders.findMany({
      where: { status: 'COMPROBANTE_ENVIADO' }, orderBy: { created_at: 'asc' },
      select: { id: true, event_id: true, total_amount: true, created_at: true, reservation_expires_at: true, events: { select: { name: true } }, users: { select: { id: true, first_name: true, last_name: true, email: true } }, tickets: { select: { beneficiary_name: true, beneficiary_email: true, ticket_types: { select: { name: true } } } }, payment_receipts: { orderBy: { created_at: 'desc' }, take: 1, select: { id: true, created_at: true, approved: true, media_assets: { select: { public_id: true, mime_type: true, original_filename: true } } } } },
    });
    return rows.map((order) => ({ id: order.id.toString(), eventId: order.event_id.toString(), eventName: order.events.name, totalAmount: order.total_amount.toString(), createdAt: order.created_at, reservationExpiresAt: order.reservation_expires_at, buyer: order.users, tickets: order.tickets, receipt: order.payment_receipts[0] ? { id: order.payment_receipts[0].id.toString(), createdAt: order.payment_receipts[0].created_at, fileName: order.payment_receipts[0].media_assets.original_filename, url: this.storage.receiptUrl(order.payment_receipts[0].media_assets.public_id, order.payment_receipts[0].media_assets.mime_type) } : null }));
  }

  async review(session: any, orderId: bigint, dto: ReviewPaymentDto) {
    this.assertAdmin(session);
    if (!dto.approved && !dto.rejectionReason?.trim()) throw new BadRequestException('Indica el motivo del rechazo.');
    return this.prisma.$transaction(async (tx) => {
      const order = await tx.orders.findUnique({ where: { id: orderId }, select: { id: true, status: true } });
      if (!order) throw new NotFoundException('Orden no encontrada.');
      await tx.$queryRaw`SELECT id FROM orders WHERE id = ${orderId} FOR UPDATE`;
      if (order.status !== 'COMPROBANTE_ENVIADO') throw new ConflictException('Solo se revisan órdenes con comprobante enviado.');
      const receipt = await tx.payment_receipts.findFirst({ where: { order_id: orderId, approved: null }, orderBy: { created_at: 'desc' }, select: { id: true } });
      if (!receipt) throw new ConflictException('No hay un comprobante pendiente de revisión.');
      await tx.payment_receipts.update({ where: { id: receipt.id }, data: { approved: dto.approved, rejection_reason: dto.approved ? null : dto.rejectionReason!.trim(), reviewed_by: BigInt(session.user.id), reviewed_at: new Date() } });
      await tx.orders.update({ where: { id: orderId }, data: { status: dto.approved ? 'APROBADA' : 'RECHAZADA', updated_at: new Date() } });
      await tx.tickets.updateMany({ where: { order_id: orderId, status: 'PENDIENTE' }, data: { status: dto.approved ? 'VALIDA' : 'CANCELADA', updated_at: new Date() } });
      return { orderId: orderId.toString(), status: dto.approved ? 'APROBADA' : 'RECHAZADA', message: dto.approved ? 'Pago aprobado.' : 'Pago rechazado.' };
    });
  }

  private assertAdmin(session: any) { if (session?.user?.globalRole !== 'ADMIN') throw new ForbiddenException('Solo administración revisa pagos.'); }
}
