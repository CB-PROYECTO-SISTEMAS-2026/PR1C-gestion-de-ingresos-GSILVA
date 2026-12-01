import { ForbiddenException, Injectable } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { serialize } from '../common/serialize';

@Injectable()
export class HelperProductsService {
  constructor(private readonly prisma: PrismaService) {}

  async list(session: any, eventId: bigint) {
    const userId = BigInt(session?.user?.id ?? 0);
    if (!userId) throw new ForbiddenException('Inicia sesión para continuar.');
    const now = new Date();
    const assignment = await this.prisma.event_assignments.findFirst({ where: { id: BigInt(session?.currentAssignment?.id ?? 0), user_id: userId, event_id: eventId, role: 'HELPER', status: 'ACTIVA', start_date: { lte: now }, OR: [{ end_date: null }, { end_date: { gt: now } }] }, select: { id: true } });
    if (!assignment) throw new ForbiddenException('No tienes una asignación activa de Ayudante para este evento.');
    const stores = await this.prisma.helper_assignments.findMany({
      where: { user_id: userId, event_id: eventId, status: 'ACTIVA', start_date: { lte: now }, OR: [{ end_date: null }, { end_date: { gt: now } }], stores: { event_stores: { some: { event_id: eventId } } } },
      select: { stores: { select: { id: true, name: true, store_products: { where: { is_available: true }, select: { price_override: true, products: { select: { id: true, name: true, description: true, base_price: true } } }, orderBy: { id: 'asc' } } } } },
      orderBy: [{ store_id: 'asc' }, { id: 'asc' }],
    });
    return serialize(stores.map(({ stores: store }) => ({ id: store.id, name: store.name, products: store.store_products.map(({ price_override, products }) => ({ ...products, price: price_override ?? products.base_price })) })));
  }
}
