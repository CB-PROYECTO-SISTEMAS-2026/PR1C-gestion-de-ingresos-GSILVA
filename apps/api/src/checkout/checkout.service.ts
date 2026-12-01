import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { createHash, randomBytes } from 'node:crypto';
import { PrismaService } from '../prisma/prisma.service';
import { serialize } from '../common/serialize';
import { CreateOrderDto } from './checkout.dto';
import { MailService } from '../mail/mail.service';

const activeOrderFilter = (now = new Date()) => ({ OR: [
  { status: { in: ['COMPROBANTE_ENVIADO', 'PENDIENTE_APROBACION', 'APROBADA'] } },
  { status: 'ESPERANDO_PAGO', reservation_expires_at: { gt: now } },
] });

@Injectable()
export class CheckoutService {
  constructor(private readonly prisma: PrismaService, private readonly mail: MailService) {}

  async availability(eventId: bigint) {
    const event = await this.prisma.events.findFirst({
      where: { id: eventId, status: { in: ['PROGRAMADO', 'ACTIVO'] }, end_at: { gt: new Date() } },
      select: { id: true, max_capacity: true, bank_instructions: true, media_assets_events_bank_qr_asset_idTomedia_assets: { select: { url: true } }, ticket_types: { where: { is_active: true }, orderBy: { created_at: 'asc' } } },
    });
    if (!event) throw new NotFoundException('Evento no disponible para compra.');
    const now = new Date();
    const eventTaken = await this.prisma.tickets.count({ where: { event_id: eventId, status: { in: ['PENDIENTE', 'VALIDA'] }, orders: activeOrderFilter(now) } });
    const eventAvailable = Math.max(0, event.max_capacity - eventTaken);
    const types = await Promise.all(event.ticket_types.map(async (type) => {
      const taken = await this.prisma.tickets.count({ where: { event_id: eventId, ticket_type_id: type.id, status: { in: ['PENDIENTE', 'VALIDA'] }, orders: activeOrderFilter(now) } });
      const quota = type.quota ?? event.max_capacity;
      return { id: type.id, name: type.name, description: type.description, price: type.price, quota, available: Math.max(0, Math.min(quota - taken, eventAvailable)) };
    }));
    return serialize({ eventId, eventAvailable, bankQrUrl: event.media_assets_events_bank_qr_asset_idTomedia_assets?.url ?? null, bankInstructions: event.bank_instructions, usesExternalPayment: true, types });
  }

  async create(userId: bigint, eventId: bigint, dto: CreateOrderDto) {
    const quantities = new Map<string, number>();
    for (const line of dto.lines) quantities.set(line.ticketTypeId, (quantities.get(line.ticketTypeId) ?? 0) + line.quantity);
    for (const line of dto.lines) {
      if (line.beneficiaries && line.beneficiaries.length !== line.quantity) {
        throw new BadRequestException('Indica un beneficiario para cada entrada de terceros.');
      }
    }
    const count = [...quantities.values()].reduce((sum, value) => sum + value, 0);
    if (count > 20) throw new BadRequestException('Máximo 20 entradas por compra.');
    const buyer = await this.prisma.users.findUnique({ where: { id: userId }, select: { id: true, email: true, status: true } });
    if (!buyer || buyer.status !== 'ACTIVE') throw new NotFoundException('Cuenta activa requerida para comprar.');

    const invitationsToSend: Array<{ email: string; name: string; token: string }> = [];
    const order = await this.prisma.$transaction(async (tx) => {
      const [event] = await tx.$queryRaw<{ id: bigint; name: string; max_capacity: number; status: string; end_at: Date; bank_qr_asset_id: bigint | null }[]>`SELECT id, name, max_capacity, status, end_at, bank_qr_asset_id FROM events WHERE id = ${eventId} FOR UPDATE`;
      if (!event || !['PROGRAMADO', 'ACTIVO'].includes(event.status) || event.end_at <= new Date()) throw new NotFoundException('Evento no disponible para compra.');
      if (!event.bank_qr_asset_id) throw new ConflictException('Este evento todavía no tiene un QR bancario configurado.');
      const typeIds = [...quantities.keys()].map((id) => BigInt(id));
      const types = await tx.ticket_types.findMany({ where: { event_id: eventId, id: { in: typeIds }, is_active: true } });
      const byId = new Map(types.map((type) => [type.id.toString(), type]));
      if (byId.size !== typeIds.length) throw new BadRequestException('Uno de los tipos de entrada ya no está disponible.');

      const now = new Date();
      const eventTaken = await tx.tickets.count({ where: { event_id: eventId, status: { in: ['PENDIENTE', 'VALIDA'] }, orders: activeOrderFilter(now) } });
      if (eventTaken + count > event.max_capacity) throw new ConflictException(`Aforo agotado: quedan ${Math.max(0, event.max_capacity - eventTaken)} lugares.`);
      let total = new Prisma.Decimal(0);
      for (const [typeId, quantity] of quantities) {
        const type = byId.get(typeId)!;
        const taken = await tx.tickets.count({ where: { event_id: eventId, ticket_type_id: type.id, status: { in: ['PENDIENTE', 'VALIDA'] }, orders: activeOrderFilter(now) } });
        const available = (type.quota ?? event.max_capacity) - taken;
        if (quantity > available) throw new ConflictException(`No quedan suficientes entradas de ${type.name}.`);
        total = total.plus(type.price.mul(quantity));
      }
      const reservationMinutes = Number(process.env.RESERVATION_MINUTES || '30');
      if (!Number.isInteger(reservationMinutes) || reservationMinutes < 1 || reservationMinutes > 1440) throw new BadRequestException('RESERVATION_MINUTES debe ser un número entero entre 1 y 1440.');
      const reservationExpiresAt = new Date(Date.now() + reservationMinutes * 60_000);
      const created = await tx.orders.create({ data: { event_id: eventId, buyer_user_id: userId, status: 'ESPERANDO_PAGO', reserved_quantity: count, total_amount: total, reservation_expires_at: reservationExpiresAt } });
      for (const [typeId, quantity] of quantities) {
        const type = byId.get(typeId)!;
        const line = dto.lines.find((item) => item.ticketTypeId === typeId)!;
        const recipients = line.beneficiaries?.map((person) => ({
          email: person.email.trim().toLowerCase(), name: person.name.trim() || person.email.trim(),
        })) ?? Array.from({ length: quantity }, () => ({ email: buyer.email, name: buyer.email }));
        const accounts = recipients.length ? await tx.users.findMany({
          where: { status: 'ACTIVE', OR: recipients.map(({ email }) => ({ email: { equals: email, mode: 'insensitive' as const } })) },
          select: { id: true, email: true },
        }) : [];
        for (const recipient of recipients) {
          const account = accounts.find((item) => item.email.toLowerCase() === recipient.email);
          const ticket = await tx.tickets.create({ data: {
            order_id: created.id, event_id: eventId, ticket_type_id: type.id,
            beneficiary_user_id: account?.id ?? (recipient.email === buyer.email.toLowerCase() ? userId : null),
            beneficiary_email: recipient.email, beneficiary_name: recipient.name,
            unit_price_snapshot: type.price, status: 'PENDIENTE',
          }, select: { id: true } });
          if (!account && recipient.email !== buyer.email.toLowerCase()) {
            const token = randomBytes(32).toString('hex');
            await tx.invitations.create({ data: {
              ticket_id: ticket.id, email: recipient.email, token: createHash('sha256').update(token).digest('hex'),
              status: 'PENDIENTE', expires_at: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000),
            } });
            invitationsToSend.push({ email: recipient.email, name: recipient.name, token });
          }
        }
      }
      return { id: created.id, eventId, eventName: event.name, status: created.status, quantity: count, totalAmount: total, reservationExpiresAt };
    });
    const invitationWarnings: string[] = [];
    for (const invite of invitationsToSend) {
      try { await this.mail.sendTicketInvitation(invite.email, invite.name, order.eventName, invite.token); }
      catch { invitationWarnings.push(invite.email); }
    }
    return serialize({ ...order, invitationWarning: invitationWarnings.length ? `No se pudo enviar la invitación a: ${invitationWarnings.join(', ')}. Revisa el servicio de correo.` : null });
  }
}
