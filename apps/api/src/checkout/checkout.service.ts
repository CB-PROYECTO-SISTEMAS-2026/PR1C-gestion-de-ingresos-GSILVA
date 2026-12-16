import { BadRequestException, ConflictException, ForbiddenException, Injectable, Logger, NotFoundException, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { StorageService } from '../storage/storage.service';
import { MailService } from '../mail/mail.service';
import { serialize } from '../common/serialize';
import { assertIdentityComplete } from '../common/identity';
import { EventManagementService, idOf } from '../event-management/event-management.service';
import { CreateOrderDto } from './checkout.dto';
import { CredentialsService } from '../credentials/credentials.service';
import { InvitationsService } from '../invitations/invitations.service';
import { isSupportedImage } from '../storage/file-options';
import { recordAudit } from '../audit/audit.service';

const orderInclude = {
  users: { select: { id: true, first_name: true, last_name: true, email: true } },
  events: { select: { id: true, name: true, start_at: true, end_at: true, location: true, access_mode: true, primary_color: true, accent_color: true, bank_instructions: true, media_assets_events_bank_qr_asset_idTomedia_assets: { select: { url: true } }, media_assets_events_banner_asset_idTomedia_assets: { select: { url: true } }, media_assets_events_logo_asset_idTomedia_assets: { select: { url: true } } } },
  tickets: { include: { ticket_types: { select: { id: true, name: true, ticket_type_days: { select: { event_days: { select: { id: true, day_date: true, name: true } } } } } } } },
  payment_receipts: { include: { media_assets: { select: { public_id: true, original_filename: true, mime_type: true } } }, orderBy: { created_at: 'desc' as const } },
};
export function effectiveAccessMode(event: { access_mode: string; wristband_cutoff_at: Date | null }, now: Date): 'PHYSICAL' | 'VIRTUAL' {
  return event.access_mode === 'VIRTUAL_QR' || (event.wristband_cutoff_at !== null && event.wristband_cutoff_at <= now) ? 'VIRTUAL' : 'PHYSICAL';
}
const committedOrder = () => ({ OR: [{ status: 'APROBADA' }, { status: 'PENDIENTE_APROBACION' }, { status: 'ESPERANDO_PAGO', reservation_expires_at: { gt: new Date() } }] });
const RECONCILE_EVERY_MS = 60_000;

@Injectable()
export class CheckoutService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(CheckoutService.name);
  private sweep?: NodeJS.Timeout;
  private reconciling = false;
  constructor(private readonly prisma: PrismaService, private readonly events: EventManagementService, private readonly storage: StorageService, private readonly mail: MailService, private readonly credentials: CredentialsService, private readonly invitations: InvitationsService) {}

  /** El arranque no espera al reconciliador: si la base tarda, la API levanta igual y el siguiente ciclo reintenta. */
  onModuleInit() {
    if (process.env.DISABLE_BACKGROUND_JOBS === 'true') return;
    void this.safeReconcile();
    this.sweep = setInterval(() => void this.safeReconcile(), RECONCILE_EVERY_MS);
  }
  onModuleDestroy() { if (this.sweep) clearInterval(this.sweep); }

  /** Nunca se solapa consigo mismo; un fallo temporal (P1001, P2028…) se registra y no tumba la API. */
  async safeReconcile() {
    if (this.reconciling) return;
    this.reconciling = true;
    try { await this.reconcileExpired(); }
    catch (error) { this.logger.warn(`Reconciliación de reservas pospuesta: ${error instanceof Error ? error.message.split('\n')[0] : 'error desconocido'}`); }
    finally { this.reconciling = false; }
  }

  /**
   * Corrige P2028: antes era una transacción interactiva (espera máxima 2 s por conexión). Ahora son dos sentencias
   * en un lote atómico corto, sin callbacks: vencer reservas sin comprobante y liberar sus entradas. Es idempotente.
   */
  async reconcileExpired() {
    const now = new Date();
    const [expired, released] = await this.prisma.$transaction([
      this.prisma.orders.updateMany({ where: { status: 'ESPERANDO_PAGO', reservation_expires_at: { lte: now }, payment_receipts: { none: {} } }, data: { status: 'EXPIRADA', updated_at: now } }),
      this.prisma.tickets.updateMany({ where: { status: 'PENDIENTE', orders: { status: 'EXPIRADA' } }, data: { status: 'CANCELADA', updated_at: now } }),
    ]);
    return { expired: expired.count, released: released.count };
  }
  private holdMinutes() {
    const value = Number(process.env.RESERVATION_MINUTES || '30');
    if (!Number.isInteger(value) || value < 1 || value > 1440) throw new BadRequestException('RESERVATION_MINUTES debe estar entre 1 y 1440.');
    return value;
  }
  private shape(order: any) {
    const { payment_receipts, tickets, ...rest } = order;
    return serialize({ ...rest,
      tickets: tickets?.map(({ ticket_types, ...ticket }: any) => ({ ...ticket, ticket_types: { id: ticket_types.id, name: ticket_types.name, days: ticket_types.ticket_type_days?.map((d: any) => d.event_days) ?? [] } })),
      payment_receipts: payment_receipts?.map((r: any) => ({ id: r.id, created_at: r.created_at, reviewed_at: r.reviewed_at, approved: r.approved, rejection_reason: r.rejection_reason, original_filename: r.media_assets.original_filename, url: this.storage.receiptUrl(r.media_assets.public_id, r.media_assets.mime_type) })) });
  }

  async availability(eventId: bigint) {
    const event = await this.prisma.events.findFirst({ where: { id: eventId, status: { in: ['PROGRAMADO','ACTIVO'] }, end_at: { gt: new Date() } }, select: { id: true, name: true, access_mode: true, wristband_cutoff_at: true, bank_qr_asset_id: true, ticket_types: { include: { ticket_type_days: { select: { event_day_id: true } } } } } });
    if (!event) throw new NotFoundException('Evento no disponible.');
    const cap = await this.events.capacity(eventId);
    const types = await Promise.all(event.ticket_types.filter(t => t.is_active).map(async t => {
      const taken = await this.prisma.tickets.count({ where: { ticket_type_id: t.id, orders: committedOrder() } });
      const days = cap.days.filter(d => t.ticket_type_days.some(td => td.event_day_id === d.id));
      const dayRoom = days.length ? Math.min(...days.map(d => d.available)) : 0;
      return { id: t.id, name: t.name, description: t.description, price: t.price, quota: t.quota, available: Math.min(dayRoom, Math.max(0, (t.quota ?? cap.total) - taken)), sale_start_at: t.sale_start_at, sale_end_at: t.sale_end_at, day_ids: days.map(d => d.id), full_pass: days.length > 1 && days.length === cap.days.filter(d => d.status === 'ACTIVO').length };
    }));
    const now = new Date();
    return serialize({ capacity: cap, days: cap.days, bankConfigured: !!event.bank_qr_asset_id, types, configuredAccessMode: event.access_mode, effectiveAccessMode: effectiveAccessMode(event, now), physicalCutoffAt: event.wristband_cutoff_at, physicalCutoffExpired: !!event.wristband_cutoff_at && now >= event.wristband_cutoff_at });
  }

  /**
   * Reserva con bloqueo del evento: valida cupo por tipo y aforo por jornada (un Full Pass ocupa un lugar en cada día
   * que cubre). Las entradas para correos con cuenta activa se vinculan; las demás generan una invitación.
   */
  async create(userId: bigint, eventId: bigint, dto: CreateOrderDto) {
    const count = dto.lines.reduce((n, l) => n + l.beneficiaries.length, 0);
    if (count > 20) throw new BadRequestException('Máximo 20 entradas por orden.');
    const buyer = await this.prisma.users.findUniqueOrThrow({ where: { id: userId }, select: { document_number: true } });
    assertIdentityComplete(buyer);
    const emails = dto.lines.flatMap(l => l.beneficiaries.map(b => b.email.trim().toLowerCase()));
    const orderId = await this.prisma.$transaction(async tx => {
      await tx.$queryRaw`SELECT id FROM events WHERE id = ${eventId} FOR UPDATE`;
      const event = await tx.events.findUnique({ where: { id: eventId }, include: { ticket_types: { include: { ticket_type_days: { select: { event_day_id: true } } } } } });
      if (!event || !['PROGRAMADO','ACTIVO'].includes(event.status) || event.end_at <= new Date()) throw new NotFoundException('Evento no disponible para compra.');
      if (!event.bank_qr_asset_id) throw new ConflictException('El QR bancario oficial aún no está configurado. No se puede reservar.');
      const typeMap = new Map(event.ticket_types.map(t => [t.id.toString(), t]));
      const quantities = new Map<string, number>();
      let total = new Prisma.Decimal(0);
      for (const line of dto.lines) {
        const type = typeMap.get(line.ticketTypeId);
        if (!type || !type.is_active) throw new BadRequestException('Tipo de entrada no disponible.');
        if ((type.sale_start_at && type.sale_start_at > new Date()) || (type.sale_end_at && type.sale_end_at <= new Date())) throw new BadRequestException('Este tipo está fuera de su periodo de venta.');
        quantities.set(line.ticketTypeId, (quantities.get(line.ticketTypeId) ?? 0) + line.beneficiaries.length);
        total = total.plus(type.price.mul(line.beneficiaries.length));
      }
      const days = await this.events.dayCapacity(eventId, tx);
      const perDay = new Map<string, number>();
      for (const [typeId, quantity] of quantities) {
        const type = typeMap.get(typeId)!;
        const taken = await tx.tickets.count({ where: { ticket_type_id: type.id, orders: committedOrder() } });
        if (taken + quantity > (type.quota ?? event.max_capacity)) throw new ConflictException(`No quedan suficientes entradas de ${type.name}.`);
        if (!type.ticket_type_days.length) throw new ConflictException(`${type.name} no tiene jornadas asignadas.`);
        for (const { event_day_id } of type.ticket_type_days) perDay.set(event_day_id.toString(), (perDay.get(event_day_id.toString()) ?? 0) + quantity);
      }
      for (const [dayId, quantity] of perDay) {
        const day = days.find(d => d.id.toString() === dayId);
        if (!day || day.status !== 'ACTIVO') throw new ConflictException('Una de las jornadas ya no está disponible.');
        if (quantity > day.available) throw new ConflictException(`El aforo de ${day.name || day.date} cambió: quedan ${day.available} lugares. Actualiza y vuelve a intentar.`);
      }
      const accounts = await tx.users.findMany({ where: { status: 'ACTIVE', OR: emails.map(email => ({ email: { equals: email, mode: 'insensitive' as const } })) }, select: { id: true, email: true } });
      const order = await tx.orders.create({ data: { event_id: eventId, buyer_user_id: userId, status: 'ESPERANDO_PAGO', reserved_quantity: count, reservation_expires_at: new Date(Date.now() + this.holdMinutes() * 60_000), total_amount: total } });
      for (const line of dto.lines) {
        const type = typeMap.get(line.ticketTypeId)!;
        for (const beneficiary of line.beneficiaries) {
          const email = beneficiary.email.trim().toLowerCase();
          const account = accounts.find(a => a.email.toLowerCase() === email);
          const ticket = await tx.tickets.create({ data: { order_id: order.id, event_id: eventId, ticket_type_id: type.id, beneficiary_user_id: account?.id ?? null, beneficiary_email: email, beneficiary_name: beneficiary.name.trim(), unit_price_snapshot: type.price, status: 'PENDIENTE' } });
          // El correo se envía al aprobar el pago: así "Has recibido una entrada" nunca anuncia una reserva que vence.
          if (!account) await this.invitations.ticketInvitation(tx, { id: ticket.id, event_id: eventId, beneficiary_email: email });
        }
      }
      return order.id;
    });
    return this.get(userId, orderId);
  }

  async get(userId: bigint, orderId: bigint, adminEventId?: bigint) {
    const order = await this.prisma.orders.findUnique({ where: { id: orderId }, include: orderInclude });
    if (!order) throw new NotFoundException('Orden no encontrada.');
    if (adminEventId ? order.event_id !== adminEventId : order.buyer_user_id !== userId) throw new ForbiddenException('No tienes acceso a esta orden.');
    return this.shape(order);
  }

  async mine(userId: bigint) {
    const orders = await this.prisma.orders.findMany({ where: { buyer_user_id: userId }, include: orderInclude, orderBy: { created_at: 'desc' } });
    return orders.map(o => this.shape(o));
  }

  async myTickets(userId: bigint) {
    const tickets = await this.prisma.tickets.findMany({ where: { beneficiary_user_id: userId }, select: { id: true, status: true, beneficiary_name: true, beneficiary_email: true, access_mode: true, unit_price_snapshot: true, events: { select: { id: true, name: true, status: true, start_at: true, end_at: true, location: true, venue_name: true, access_mode: true, primary_color: true, accent_color: true, points_expire_at: true, media_assets_events_banner_asset_idTomedia_assets: { select: { url: true } }, media_assets_events_logo_asset_idTomedia_assets: { select: { url: true } } } }, ticket_types: { select: { name: true, ticket_type_days: { select: { event_days: { select: { id: true, day_date: true, name: true, start_at: true, end_at: true, status: true } } } } } }, orders: { select: { status: true, users: { select: { first_name: true, last_name: true } } } }, access_credentials: { where: { status: 'ACTIVO' }, select: { public_code: true, type: true } } }, orderBy: { created_at: 'desc' } });
    return serialize(tickets.map(t => ({ ...t, ticket_types: { name: t.ticket_types.name, days: t.ticket_types.ticket_type_days.map(d => d.event_days).sort((a, b) => +a.start_at - +b.start_at) }, buyer: t.orders.users, valid: t.status === 'VALIDA' && t.orders.status === 'APROBADA' })));
  }

  async cancel(userId: bigint, orderId: bigint) {
    return this.prisma.$transaction(async tx => {
      await tx.$queryRaw`SELECT id FROM orders WHERE id = ${orderId} FOR UPDATE`;
      const order = await tx.orders.findUnique({ where: { id: orderId } });
      if (!order || order.buyer_user_id !== userId) throw new NotFoundException('Orden no encontrada.');
      if (order.status !== 'ESPERANDO_PAGO') throw new ConflictException('Esta orden ya no puede cancelarse.');
      await tx.orders.update({ where: { id: orderId }, data: { status: 'CANCELADA', updated_at: new Date() } });
      await tx.tickets.updateMany({ where: { order_id: orderId }, data: { status: 'CANCELADA' } });
      await tx.invitations.updateMany({ where: { tickets: { order_id: orderId }, status: 'PENDIENTE' }, data: { status: 'REVOCADA' } });
      return { message: 'Orden cancelada y cupos liberados.' };
    });
  }

  /** Reenvía (rotando el token) las invitaciones de entradas sin titular de una orden vigente. */
  async resendInvitations(userId: bigint, orderId: bigint) {
    const pending: { email: string; name: string; token: string }[] = [];
    const order = await this.prisma.$transaction(async tx => {
      await tx.$queryRaw`SELECT id FROM orders WHERE id = ${orderId} FOR UPDATE`;
      const row = await tx.orders.findUnique({ where: { id: orderId }, include: { tickets: true, events: { select: { name: true, start_at: true, primary_color: true } }, users: { select: { first_name: true, last_name: true } } } });
      if (!row || row.buyer_user_id !== userId) throw new NotFoundException('Orden no encontrada.');
      if (['CANCELADA','RECHAZADA','EXPIRADA'].includes(row.status)) throw new ConflictException('Esta orden ya no admite invitaciones.');
      for (const ticket of row.tickets.filter(t => !t.beneficiary_user_id)) pending.push({ email: ticket.beneficiary_email, name: ticket.beneficiary_name || 'Hola', token: await this.invitations.ticketInvitation(tx, ticket) });
      return row;
    });
    if (!pending.length) return { message: 'Todos los beneficiarios ya tienen cuenta.' };
    let failures = 0;
    for (const invite of pending) {
      const sent = await this.mail.sendSafely('invitación de entrada', () => this.mail.sendTicketInvitation(invite.email, invite.name, order.events.name, invite.token, { buyerName: `${order.users.first_name} ${order.users.last_name}`, confirmed: order.status === 'APROBADA', startsAt: order.events.start_at, color: order.events.primary_color }));
      if (!sent) failures++;
    }
    if (failures) throw new ConflictException('No se pudo enviar una invitación. Puedes reintentar más tarde.');
    return { message: `Invitaciones reenviadas (${pending.length}).` };
  }

  async receipt(userId: bigint, orderId: bigint, file?: Express.Multer.File) {
    if (!file || !isSupportedImage(file)) throw new BadRequestException('Adjunta una imagen JPG, PNG o WEBP válida.');
    const order = await this.prisma.orders.findUnique({ where: { id: orderId }, select: { buyer_user_id: true, status: true, reservation_expires_at: true } });
    if (!order || order.buyer_user_id !== userId) throw new NotFoundException('Orden no encontrada.');
    if (order.status !== 'ESPERANDO_PAGO' || !order.reservation_expires_at || order.reservation_expires_at <= new Date()) throw new ConflictException('La reserva venció o ya tiene comprobante.');
    const uploaded = await this.storage.uploadReceipt(file);
    try {
      await this.prisma.$transaction(async tx => {
        await tx.$queryRaw`SELECT id FROM orders WHERE id = ${orderId} FOR UPDATE`;
        const locked = await tx.orders.findUnique({ where: { id: orderId } });
        if (!locked || locked.status !== 'ESPERANDO_PAGO' || !locked.reservation_expires_at || locked.reservation_expires_at <= new Date()) throw new ConflictException('La reserva venció o ya tiene comprobante.');
        const asset = await tx.media_assets.create({ data: { provider: uploaded.provider, public_id: uploaded.publicId, url: uploaded.secureUrl, mime_type: uploaded.mimeType, size_bytes: BigInt(uploaded.bytes), original_filename: uploaded.originalFilename, width: uploaded.width, height: uploaded.height, resource_type: 'image', uploaded_by: userId } });
        await tx.payment_receipts.create({ data: { order_id: orderId, asset_id: asset.id } });
        await tx.orders.update({ where: { id: orderId }, data: { status: 'PENDIENTE_APROBACION', updated_at: new Date() } });
      });
    } catch (error) { await this.storage.remove(uploaded.publicId, 'authenticated').catch(() => undefined); throw error; }
    return this.get(userId, orderId);
  }

  async pending(session: any, eventId: bigint) {
    this.events.assertAdmin(session);
    if (!await this.prisma.events.findUnique({ where: { id: eventId } })) throw new NotFoundException('Evento no encontrado.');
    const orders = await this.prisma.orders.findMany({ where: { event_id: eventId, status: 'PENDIENTE_APROBACION' }, include: orderInclude, orderBy: { created_at: 'asc' } });
    return orders.map(o => this.shape(o));
  }

  /**
   * Pagos de entradas de TODOS los eventos para administración. Por defecto, los comprobantes por revisar (más antiguos
   * primero); con `status` se consulta el historial (aprobadas, rechazadas, en espera de pago o vencidas).
   */
  async payments(session: any, filters: { status?: string; eventId?: bigint }) {
    this.events.assertAdmin(session);
    const status = filters.status || 'PENDIENTE_APROBACION';
    const allowed = ['PENDIENTE_APROBACION', 'APROBADA', 'RECHAZADA', 'ESPERANDO_PAGO', 'EXPIRADA', 'CANCELADA'];
    if (!allowed.includes(status)) throw new BadRequestException('Estado de pago inválido.');
    const where = { status, ...(filters.eventId ? { event_id: filters.eventId } : {}) };
    const [orders, counts] = await Promise.all([
      this.prisma.orders.findMany({ where, include: orderInclude, orderBy: { [status === 'PENDIENTE_APROBACION' ? 'created_at' : 'updated_at']: status === 'PENDIENTE_APROBACION' ? 'asc' : 'desc' }, take: 120 }),
      this.prisma.orders.groupBy({ by: ['status'], where: filters.eventId ? { event_id: filters.eventId } : {}, _count: { _all: true }, _sum: { total_amount: true } }),
    ]);
    return serialize({ orders: orders.map(o => this.shape(o)), counts: counts.map(c => ({ status: c.status, count: c._count._all, amount: (c._sum.total_amount ?? new Prisma.Decimal(0)).toFixed(2) })) });
  }

  async review(session: any, eventId: bigint, orderId: bigint, decision: 'APPROVE' | 'REJECT', reason?: string) {
    this.events.assertAdmin(session);
    if (decision === 'REJECT' && !reason?.trim()) throw new BadRequestException('Indica el motivo del rechazo.');
    const notices: { email: string; name: string; token?: string; ticketType: string }[] = [];
    const changed = await this.prisma.$transaction(async tx => {
      await tx.$queryRaw`SELECT id FROM orders WHERE id = ${orderId} FOR UPDATE`;
      const order = await tx.orders.findUnique({ where: { id: orderId }, include: { payment_receipts: true, tickets: { include: { ticket_types: { select: { name: true } }, users: { select: { email: true, first_name: true } } } } } });
      if (!order || order.event_id !== eventId) throw new NotFoundException('Orden no encontrada en este evento.');
      if (order.status === 'APROBADA' && decision === 'APPROVE') return false;
      if (order.status === 'RECHAZADA' && decision === 'REJECT') return false;
      if (order.status !== 'PENDIENTE_APROBACION') throw new ConflictException('Esta orden ya fue revisada o no está pendiente.');
      if (order.payment_receipts.length !== 1 || order.tickets.length !== order.reserved_quantity || order.tickets.some(t => t.status !== 'PENDIENTE' || t.event_id !== eventId)) throw new ConflictException('La orden es inconsistente; requiere revisión manual.');
      const approved = decision === 'APPROVE';
      const event = await tx.events.findUniqueOrThrow({ where: { id: eventId }, select: { access_mode: true, wristband_cutoff_at: true } });
      const accessMode = effectiveAccessMode(event, new Date());
      await tx.payment_receipts.update({ where: { id: order.payment_receipts[0].id }, data: { reviewed_by: idOf(session.user.id), reviewed_at: new Date(), approved, rejection_reason: approved ? null : reason!.trim() } });
      await tx.tickets.updateMany({ where: { order_id: orderId, status: 'PENDIENTE' }, data: { status: approved ? 'VALIDA' : 'CANCELADA', access_mode: approved ? accessMode : undefined, updated_at: new Date() } });
      if (approved && accessMode === 'VIRTUAL') {
        await this.credentials.issueVirtualForTickets(tx, order.tickets.map(ticket => ticket.id), eventId);
      }
      if (approved) for (const ticket of order.tickets) {
        if (ticket.users) notices.push({ email: ticket.users.email, name: ticket.users.first_name, ticketType: ticket.ticket_types.name });
        else notices.push({ email: ticket.beneficiary_email, name: ticket.beneficiary_name || 'Hola', ticketType: ticket.ticket_types.name, token: await this.invitations.ticketInvitation(tx, ticket) });
      } else await tx.invitations.updateMany({ where: { tickets: { order_id: orderId }, status: 'PENDIENTE' }, data: { status: 'REVOCADA' } });
      await tx.orders.update({ where: { id: orderId }, data: { status: approved ? 'APROBADA' : 'RECHAZADA', updated_at: new Date() } });
      await recordAudit(tx, { eventId, actorUserId: idOf(session.user.id), action: approved ? 'ORDER_APPROVED' : 'ORDER_REJECTED', entityType: 'ORDER', entityId: orderId, result: 'SUCCESS', reason: approved ? null : reason!.trim() });
      return true;
    }, { maxWait: 10_000, timeout: 30_000 });
    if (changed && notices.length) {
      const order = await this.prisma.orders.findUniqueOrThrow({ where: { id: orderId }, select: { users: { select: { first_name: true, last_name: true } }, events: { select: { name: true, start_at: true, primary_color: true } } } });
      for (const notice of notices) {
        await this.mail.sendSafely('entrada confirmada', () => notice.token
          ? this.mail.sendTicketInvitation(notice.email, notice.name, order.events.name, notice.token, { buyerName: `${order.users.first_name} ${order.users.last_name}`, confirmed: true, startsAt: order.events.start_at, color: order.events.primary_color })
          : this.mail.sendTicketConfirmed(notice.email, { name: notice.name, eventName: order.events.name, ticketType: notice.ticketType, startsAt: order.events.start_at, color: order.events.primary_color }));
      }
    }
    return this.get(idOf(session.user.id), orderId, eventId);
  }
}
