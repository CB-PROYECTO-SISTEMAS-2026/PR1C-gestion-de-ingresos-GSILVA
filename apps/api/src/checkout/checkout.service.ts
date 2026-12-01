import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { EventManagementService, idOf } from '../event-management/event-management.service';
import { CreateOrderDto } from './checkout.dto';

@Injectable()
export class CheckoutService {
  constructor(private readonly prisma: PrismaService, private readonly events: EventManagementService) {}

  async availability(eventId: bigint) {
    const event = await this.prisma.events.findFirst({
      where: { id: eventId, status: { in: ['PROGRAMADO', 'ACTIVO'] }, end_at: { gt: new Date() } },
      include: { ticket_types: { where: { is_active: true }, orderBy: { created_at: 'asc' } } },
    });
    if (!event) throw new NotFoundException('Evento no disponible.');
    const capacity = await this.events.capacity(eventId);
    const types = await Promise.all(event.ticket_types.map(async (type) => {
      const taken = await this.prisma.tickets.count({ where: { ticket_type_id: type.id, status: { in: ['PENDIENTE', 'VALIDA'] }, orders: { status: { in: ['ESPERANDO_PAGO', 'PENDIENTE_APROBACION', 'APROBADA'] } } } });
      return { id: type.id.toString(), name: type.name, description: type.description, price: type.price.toString(), quota: type.quota, available: Math.max(0, Math.min(capacity.available, (type.quota ?? capacity.total) - taken)), sale_start_at: type.sale_start_at, sale_end_at: type.sale_end_at };
    }));
    return { event: { id: event.id.toString(), name: event.name }, capacity, types };
  }

  async create(userId: bigint, eventId: bigint, dto: CreateOrderDto) {
    const beneficiaries = dto.beneficiaries;
    const quantity = beneficiaries?.length ?? 0;
    if (!Number.isInteger(quantity) || quantity < 1 || quantity > 20) throw new BadRequestException('Selecciona entre 1 y 20 beneficiarios.');
    const orderId = await this.prisma.$transaction(async (tx) => {
      const event = await tx.events.findFirst({ where: { id: eventId, status: { in: ['PROGRAMADO', 'ACTIVO'] }, end_at: { gt: new Date() } }, include: { ticket_types: true } });
      if (!event) throw new NotFoundException('Evento no disponible para compra.');
      const type = event.ticket_types.find((candidate) => candidate.id === idOf(dto.ticketTypeId) && candidate.is_active);
      if (!type) throw new BadRequestException('Tipo de entrada no disponible.');
      const now = new Date();
      if ((type.sale_start_at && type.sale_start_at > now) || (type.sale_end_at && type.sale_end_at <= now)) throw new BadRequestException('Este tipo de entrada está fuera de su periodo de venta.');
      await this.events.assertCapacity(eventId, quantity, tx);
      const typeTaken = await tx.tickets.count({ where: { ticket_type_id: type.id, status: { in: ['PENDIENTE', 'VALIDA'] }, orders: { status: { in: ['ESPERANDO_PAGO', 'PENDIENTE_APROBACION', 'APROBADA'] } } } });
      if (typeTaken + quantity > (type.quota ?? event.max_capacity)) throw new ConflictException('No quedan suficientes entradas de este tipo.');
      const user = await tx.users.findUnique({ where: { id: userId }, select: { email: true } });
      if (!user) throw new NotFoundException('Usuario no encontrado.');
      const expiresAt = new Date(Date.now() + 30 * 60_000);
      const order = await tx.orders.create({ data: { event_id: eventId, buyer_user_id: userId, status: 'ESPERANDO_PAGO', reserved_quantity: quantity, reservation_expires_at: expiresAt, total_amount: type.price.mul(quantity) } });
      for (const beneficiary of beneficiaries) {
        const email = beneficiary.email.trim().toLowerCase();
        const account = email === user.email.toLowerCase() ? { id: userId, email_verified_at: new Date() } : await tx.users.findFirst({ where: { email: { equals: email, mode: 'insensitive' }, status: 'ACTIVE' }, select: { id: true, email_verified_at: true } });
        const beneficiaryUserId = account?.email_verified_at ? account.id : null;
        await tx.tickets.create({ data: { order_id: order.id, event_id: eventId, ticket_type_id: type.id, beneficiary_user_id: beneficiaryUserId, beneficiary_email: email, beneficiary_name: beneficiary.name.trim(), unit_price_snapshot: type.price, status: 'PENDIENTE' } });
      }
      return order.id;
    }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });
    return this.prisma.orders.findUnique({ where: { id: orderId }, include: { tickets: { include: { ticket_types: { select: { name: true } } } } } });
  }
}
