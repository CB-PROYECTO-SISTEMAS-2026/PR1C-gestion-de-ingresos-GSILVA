import { Injectable } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { serialize } from '../common/serialize';

@Injectable()
export class MyTicketsService {
  constructor(private readonly prisma: PrismaService) {}

  async list(userId: bigint) {
    const tickets = await this.prisma.tickets.findMany({
      where: { beneficiary_user_id: userId, status: 'VALIDA', orders: { status: 'APROBADA' } },
      orderBy: { created_at: 'desc' },
      select: { id: true, beneficiary_name: true, unit_price_snapshot: true, events: { select: { id: true, name: true, start_at: true, end_at: true, location: true, media_assets_events_banner_asset_idTomedia_assets: { select: { url: true } } } }, ticket_types: { select: { id: true, name: true } }, orders: { select: { status: true } } },
    });
    return serialize(tickets.map((ticket) => ({ id: ticket.id, beneficiaryName: ticket.beneficiary_name, price: ticket.unit_price_snapshot, event: ticket.events, ticketType: ticket.ticket_types, status: ticket.orders.status })));
  }
}
