import { BadRequestException, ConflictException, Injectable, NotFoundException, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { createHash, randomBytes } from 'node:crypto';
import { MailService } from '../mail/mail.service';
import { StorageService } from '../storage/storage.service';
import { serialize } from '../common/serialize';
import { isSupportedImage } from '../storage/file-options';
import { PrismaService } from '../prisma/prisma.service';
import { EventManagementService, idOf } from '../event-management/event-management.service';
import { CreateOrderDto } from './checkout.dto';
import { effectiveAccessMode } from './access-mode';
import { CredentialsService } from '../credentials/credentials.service';

@Injectable()
export class CheckoutService implements OnModuleInit, OnModuleDestroy {
  private sweep?: NodeJS.Timeout;
  constructor(private readonly prisma: PrismaService, private readonly events: EventManagementService, private readonly mail: MailService, private readonly storage: StorageService, private readonly credentials: CredentialsService) {}

  async onModuleInit() {
    await this.reconcileExpired();
    this.sweep = setInterval(() => { void this.reconcileExpired().catch(() => undefined); }, 60_000);
  }
  onModuleDestroy() { if (this.sweep) clearInterval(this.sweep); }
  private holdMinutes() {
    const minutes = Number(process.env.RESERVATION_MINUTES || '30');
    if (!Number.isInteger(minutes) || minutes < 1 || minutes > 1440) throw new BadRequestException('RESERVATION_MINUTES debe estar entre 1 y 1440.');
    return minutes;
  }
  async reconcileExpired() {
    await this.prisma.$transaction(async (tx) => {
      await tx.orders.updateMany({ where: { status: 'ESPERANDO_PAGO', reservation_expires_at: { lte: new Date() }, payment_receipts: { none: {} } }, data: { status: 'EXPIRADA', updated_at: new Date() } });
      await tx.tickets.updateMany({ where: { status: 'PENDIENTE', orders: { status: 'EXPIRADA' } }, data: { status: 'CANCELADA', updated_at: new Date() } });
    });
  }

  async availability(eventId: bigint) {
    await this.reconcileExpired();
    const event = await this.prisma.events.findFirst({
      where: { id: eventId, status: { in: ['PROGRAMADO', 'ACTIVO'] }, end_at: { gt: new Date() } },
      include: { ticket_types: { where: { is_active: true }, orderBy: { created_at: 'asc' } }, media_assets_events_bank_qr_asset_idTomedia_assets: { select: { url: true } } },
    });
    if (!event) throw new NotFoundException('Evento no disponible.');
    const capacity = await this.events.capacity(eventId);
    const types = await Promise.all(event.ticket_types.map(async (type) => {
      const taken = await this.prisma.tickets.count({ where: { ticket_type_id: type.id, status: { in: ['PENDIENTE', 'VALIDA'] }, orders: { OR: [{ status: 'APROBADA' }, { status: 'PENDIENTE_APROBACION' }, { status: 'ESPERANDO_PAGO', reservation_expires_at: { gt: new Date() } }] } } });
      return { id: type.id.toString(), name: type.name, description: type.description, price: type.price.toString(), quota: type.quota, available: Math.max(0, Math.min(capacity.available, (type.quota ?? capacity.total) - taken)), sale_start_at: type.sale_start_at, sale_end_at: type.sale_end_at };
    }));
    return { event: { id: event.id.toString(), name: event.name, bankQrUrl: event.media_assets_events_bank_qr_asset_idTomedia_assets?.url ?? null, bankInstructions: event.bank_instructions }, capacity, types };
  }

  async create(userId: bigint, eventId: bigint, dto: CreateOrderDto) {
    await this.reconcileExpired();
    const beneficiaries = dto.beneficiaries;
    const quantity = beneficiaries?.length ?? 0;
    if (!Number.isInteger(quantity) || quantity < 1 || quantity > 20) throw new BadRequestException('Selecciona entre 1 y 20 beneficiarios.');
    const invitationMails: { email: string; name: string; token: string; eventName: string }[] = [];
    const orderId = await this.prisma.$transaction(async (tx) => {
      const event = await tx.events.findFirst({ where: { id: eventId, status: { in: ['PROGRAMADO', 'ACTIVO'] }, end_at: { gt: new Date() } }, include: { ticket_types: true } });
      if (!event) throw new NotFoundException('Evento no disponible para compra.');
      const type = event.ticket_types.find((candidate) => candidate.id === idOf(dto.ticketTypeId) && candidate.is_active);
      if (!type) throw new BadRequestException('Tipo de entrada no disponible.');
      const now = new Date();
      if ((type.sale_start_at && type.sale_start_at > now) || (type.sale_end_at && type.sale_end_at <= now)) throw new BadRequestException('Este tipo de entrada está fuera de su periodo de venta.');
      await this.events.assertCapacity(eventId, quantity, tx);
      const typeTaken = await tx.tickets.count({ where: { ticket_type_id: type.id, status: { in: ['PENDIENTE', 'VALIDA'] }, orders: { OR: [{ status: 'APROBADA' }, { status: 'PENDIENTE_APROBACION' }, { status: 'ESPERANDO_PAGO', reservation_expires_at: { gt: new Date() } }] } } });
      if (typeTaken + quantity > (type.quota ?? event.max_capacity)) throw new ConflictException('No quedan suficientes entradas de este tipo.');
      const user = await tx.users.findUnique({ where: { id: userId }, select: { email: true } });
      if (!user) throw new NotFoundException('Usuario no encontrado.');
      const expiresAt = new Date(Date.now() + this.holdMinutes() * 60_000);
      const order = await tx.orders.create({ data: { event_id: eventId, buyer_user_id: userId, status: 'ESPERANDO_PAGO', reserved_quantity: quantity, reservation_expires_at: expiresAt, total_amount: type.price.mul(quantity) } });
      for (const beneficiary of beneficiaries) {
        const email = beneficiary.email.trim().toLowerCase();
        const account = email === user.email.toLowerCase() ? { id: userId, email_verified_at: new Date() } : await tx.users.findFirst({ where: { email: { equals: email, mode: 'insensitive' }, status: 'ACTIVE' }, select: { id: true, email_verified_at: true } });
        const beneficiaryUserId = account?.email_verified_at ? account.id : null;
        const ticket = await tx.tickets.create({ data: { order_id: order.id, event_id: eventId, ticket_type_id: type.id, beneficiary_user_id: beneficiaryUserId, beneficiary_email: email, beneficiary_name: beneficiary.name.trim(), unit_price_snapshot: type.price, access_mode: effectiveAccessMode(event, now), status: 'PENDIENTE' } });
        if (!beneficiaryUserId) {
          const token = randomBytes(32).toString('hex');
          await tx.invitations.create({ data: { ticket_id: ticket.id, email, token: createHash('sha256').update(token).digest('hex'), expires_at: new Date(Date.now() + 30 * 24 * 60 * 60_000) } });
          invitationMails.push({ email, name: beneficiary.name.trim(), token, eventName: event.name });
        }
      }
      return order.id;
    }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });
    let invitationWarning: string | undefined;
    for (const invite of invitationMails) {
      try { await this.mail.sendTicketInvitation(invite.email, invite.name, invite.eventName, invite.token); }
      catch { invitationWarning = 'La orden se creó, pero no se pudo enviar una invitación. Solicita un reenvío desde tus compras.'; }
    }
    const order = await this.prisma.orders.findUnique({ where: { id: orderId }, include: { tickets: { include: { ticket_types: { select: { name: true } } } } } });
    return serialize({ ...order, invitationWarning });
  }

  async myTickets(userId: bigint) {
    const tickets = await this.prisma.tickets.findMany({
      where: { beneficiary_user_id: userId, status: 'VALIDA', orders: { status: 'APROBADA' } },
      include: { events: { select: { id: true, name: true, start_at: true, end_at: true, location: true, access_mode: true } }, ticket_types: { select: { id: true, name: true, description: true } }, access_credentials: { where: { status: 'ACTIVO' }, select: { id: true, public_code: true, type: true } } },
      orderBy: { created_at: 'desc' },
    });
    return serialize(tickets);
  }

  async pending(session: any, eventId: bigint) {
    this.events.assertAdmin(session);
    const rows = await this.prisma.orders.findMany({ where: { event_id: eventId, status: 'PENDIENTE_APROBACION' }, include: { users: { select: { id: true, first_name: true, last_name: true, email: true } }, tickets: { include: { ticket_types: { select: { name: true } } } }, payment_receipts: { include: { media_assets: { select: { public_id: true, mime_type: true, original_filename: true } } }, orderBy: { created_at: 'desc' } } }, orderBy: { created_at: 'asc' } });
    return serialize(rows.map((order) => ({ ...order, payment_receipts: order.payment_receipts.map((receipt) => ({ ...receipt, receiptUrl: this.storage.receiptUrl(receipt.media_assets.public_id, receipt.media_assets.mime_type) })) })));
  }

  async review(session: any, eventId: bigint, orderId: bigint, decision: 'APPROVE' | 'REJECT', reason?: string) {
    this.events.assertAdmin(session);
    if (decision === 'REJECT' && !reason?.trim()) throw new BadRequestException('Indica el motivo del rechazo.');
    const order = await this.prisma.orders.findFirst({ where: { id: orderId, event_id: eventId, status: 'PENDIENTE_APROBACION' }, include: { payment_receipts: { select: { id: true } } } });
    if (!order || !order.payment_receipts.length) throw new NotFoundException('Pago pendiente no encontrado.');
    const accepted = decision === 'APPROVE';
    await this.prisma.$transaction(async (tx) => {
      const changed = await tx.orders.updateMany({ where: { id: orderId, event_id: eventId, status: 'PENDIENTE_APROBACION' }, data: { status: accepted ? 'APROBADA' : 'RECHAZADA', updated_at: new Date() } });
      if (changed.count !== 1) throw new ConflictException('El pago ya fue revisado.');
      await tx.payment_receipts.updateMany({ where: { order_id: orderId }, data: { approved: accepted, reviewed_by: idOf(session.user.id), reviewed_at: new Date(), rejection_reason: accepted ? null : reason!.trim() } });
      await tx.tickets.updateMany({ where: { order_id: orderId, status: 'PENDIENTE' }, data: { status: accepted ? 'VALIDA' : 'CANCELADA', updated_at: new Date() } });
      if (accepted) {
        const virtualTickets = await tx.tickets.findMany({ where: { order_id: orderId, status: 'VALIDA', access_mode: 'VIRTUAL' }, select: { id: true } });
        await this.credentials.issueVirtualForTickets(tx, virtualTickets.map((ticket) => ticket.id), eventId);
      }
    });
    return { orderId: orderId.toString(), status: accepted ? 'APROBADA' : 'RECHAZADA' };
  }

  async receipt(userId: bigint, orderId: bigint, file?: Express.Multer.File) {
    if (!file || !isSupportedImage(file)) throw new BadRequestException('Adjunta una imagen JPG, PNG o WEBP válida.');
    const order = await this.prisma.orders.findFirst({ where: { id: orderId, buyer_user_id: userId } });
    if (!order) throw new NotFoundException('Orden no encontrada.');
    if (order.status !== 'ESPERANDO_PAGO' || !order.reservation_expires_at || order.reservation_expires_at <= new Date()) throw new ConflictException('La reserva venció o ya no espera el comprobante.');
    const uploaded = await this.storage.uploadReceipt(file);
    try {
      const receipt = await this.prisma.$transaction(async (tx) => {
        const current = await tx.orders.findFirst({ where: { id: orderId, buyer_user_id: userId } });
        if (!current || current.status !== 'ESPERANDO_PAGO' || !current.reservation_expires_at || current.reservation_expires_at <= new Date()) throw new ConflictException('La reserva venció antes de guardar el comprobante.');
        const asset = await tx.media_assets.create({ data: { provider: uploaded.provider, public_id: uploaded.publicId, url: uploaded.secureUrl, mime_type: uploaded.mimeType, size_bytes: BigInt(uploaded.bytes), width: uploaded.width, height: uploaded.height, original_filename: uploaded.originalFilename, resource_type: 'image', uploaded_by: userId } });
        const saved = await tx.payment_receipts.create({ data: { order_id: orderId, asset_id: asset.id } });
        await tx.orders.update({ where: { id: orderId }, data: { status: 'PENDIENTE_APROBACION', updated_at: new Date() } });
        return { id: saved.id, orderId, uploaded: true };
      });
      return serialize(receipt);
    } catch (error) {
      await this.storage.remove(uploaded.publicId, 'authenticated').catch(() => undefined);
      throw error;
    }
  }

  async resendInvitations(userId: bigint, orderId: bigint) {
    const order = await this.prisma.orders.findFirst({ where: { id: orderId, buyer_user_id: userId }, include: { events: { select: { name: true } }, tickets: { include: { invitations: true } } } });
    if (!order) throw new NotFoundException('Orden no encontrada.');
    let sent = 0;
    for (const ticket of order.tickets) {
      if (ticket.beneficiary_user_id) continue;
      const existing = ticket.invitations.find((invite) => invite.status === 'PENDIENTE');
      if (!existing) continue;
      const token = randomBytes(32).toString('hex');
      await this.prisma.invitations.update({ where: { id: existing.id }, data: { token: createHash('sha256').update(token).digest('hex'), expires_at: new Date(Date.now() + 30 * 24 * 60 * 60_000) } });
      await this.mail.sendTicketInvitation(existing.email, ticket.beneficiary_name || existing.email, order.events.name, token);
      sent++;
    }
    if (!sent) throw new BadRequestException('No hay invitaciones pendientes para reenviar.');
    return { sent };
  }
}
