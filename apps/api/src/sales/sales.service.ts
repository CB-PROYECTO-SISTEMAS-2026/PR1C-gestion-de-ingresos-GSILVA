import { BadRequestException, ConflictException, ForbiddenException, Injectable } from '@nestjs/common';
import { createHash } from 'node:crypto';
import { PrismaService } from '../prisma/prisma.service';
import { serialize } from '../common/serialize';

type ItemInput = { productId: string; quantity: number };
@Injectable()
export class SalesService {
  constructor(private readonly prisma: PrismaService) {}

  async stores(session: any, eventId: bigint) {
    const userId = BigInt(session?.user?.id ?? 0);
    if (!userId) throw new ForbiddenException('Inicia sesión para continuar.');
    const assignmentId = BigInt(session?.currentAssignment?.id ?? 0);
    const now = new Date();
    const assignment = await this.prisma.event_assignments.findFirst({ where: { id: assignmentId, user_id: userId, event_id: eventId, role: { in: ['BUSINESS_USER', 'HELPER'] }, status: 'ACTIVA', start_date: { lte: now }, OR: [{ end_date: null }, { end_date: { gt: now } }] }, select: { role: true } });
    if (!assignment) throw new ForbiddenException('Necesitas una asignación activa de Negocio o Ayudante para este evento.');
    if (assignment.role === 'HELPER') {
      const helpers = await this.prisma.helper_assignments.findMany({ where: { user_id: userId, event_id: eventId, status: 'ACTIVA', start_date: { lte: now }, OR: [{ end_date: null }, { end_date: { gt: now } }], stores: { event_stores: { some: { event_id: eventId } } } }, select: { stores: { select: { id: true, name: true } } }, orderBy: { store_id: 'asc' } });
      return serialize(helpers.map(({ stores }) => stores));
    }
    const stores = await this.prisma.event_stores.findMany({ where: { event_id: eventId, stores: { businesses: { business_memberships: { some: { user_id: userId } }, event_businesses: { some: { event_id: eventId } } } } }, select: { stores: { select: { id: true, name: true } } }, orderBy: { store_id: 'asc' } });
    return serialize(stores.map(({ stores: store }) => store));
  }

  async products(session: any, eventId: bigint, storeId: bigint) {
    await this.context(this.prisma, session, eventId, storeId);
    const items = await this.prisma.store_products.findMany({ where: { store_id: storeId, is_available: true }, select: { price_override: true, products: { select: { id: true, name: true, description: true, base_price: true } } }, orderBy: { id: 'asc' } });
    return serialize(items.map(({ price_override, products }) => ({ ...products, price: price_override ?? products.base_price })));
  }

  private async context(db: any, session: any, eventId: bigint, storeId: bigint) {
    const userId = BigInt(session?.user?.id ?? 0);
    if (!userId) throw new ForbiddenException('Inicia sesión para continuar.');
    const now = new Date();
    const assignment = await db.event_assignments.findFirst({ where: { id: BigInt(session?.currentAssignment?.id ?? 0), user_id: userId, event_id: eventId, role: { in: ['BUSINESS_USER', 'HELPER'] }, status: 'ACTIVA', start_date: { lte: now }, OR: [{ end_date: null }, { end_date: { gt: now } }] }, select: { id: true, role: true } });
    if (!assignment) throw new ForbiddenException('Necesitas una asignación activa de Negocio o Ayudante para este evento.');
    const eventStore = await db.event_stores.findFirst({ where: { event_id: eventId, store_id: storeId }, select: { id: true } });
    if (!eventStore) throw new ForbiddenException('La tienda no pertenece a este evento.');
    if (assignment.role === 'HELPER') {
      const helper = await db.helper_assignments.findFirst({ where: { event_id: eventId, store_id: storeId, user_id: userId, status: 'ACTIVA', start_date: { lte: now }, OR: [{ end_date: null }, { end_date: { gt: now } }] }, select: { id: true } });
      if (!helper) throw new ForbiddenException('No estás asignado a esta tienda.');
    } else {
      const store = await db.stores.findFirst({ where: { id: storeId }, select: { business_id: true } });
      const participating = store && await db.event_businesses.findFirst({ where: { event_id: eventId, business_id: store.business_id, businesses: { business_memberships: { some: { user_id: userId } } } }, select: { id: true } });
      if (!participating) throw new ForbiddenException('Tu negocio no participa en este evento.');
    }
    return userId;
  }

  private async prepare(db: any, session: any, eventId: bigint, input: { token: string; storeId: string; items: ItemInput[] }): Promise<any> {
    const storeId = BigInt(input.storeId);
    const operatorId = await this.context(db, session, eventId, storeId);
    const ids = input.items.map((item) => BigInt(item.productId));
    if (new Set(ids.map(String)).size !== ids.length) throw new BadRequestException('No repitas productos; actualiza la cantidad en su lugar.');
    const token = input.token.trim();
    if (!token) throw new BadRequestException('Escanea el QR del usuario.');
    const credential = await db.access_credentials.findFirst({ where: { token_hash: createHash('sha256').update(token).digest('hex'), event_id: eventId, type: { in: ['PHYSICAL', 'VIRTUAL'] }, status: { in: ['ASIGNADO', 'ACTIVO'] } }, select: { id: true, tickets: { select: { event_id: true, status: true, beneficiary_user_id: true, users: { select: { id: true, first_name: true, last_name: true, media_assets_users_profile_photo_asset_idTomedia_assets: { select: { url: true } } } } } } } });
    const ticket = credential?.tickets;
    const buyer = ticket?.users;
    if (!credential || !ticket || ticket.event_id !== eventId || ticket.status !== 'APROBADO' || !ticket.beneficiary_user_id || !buyer) throw new BadRequestException('QR inválido o sin entrada aprobada para este evento.');
    const products = await db.store_products.findMany({ where: { store_id: storeId, product_id: { in: ids }, is_available: true, products: { id: { in: ids } } }, select: { price_override: true, products: { select: { id: true, name: true, base_price: true } } } });
    if (products.length !== ids.length) throw new BadRequestException('Uno o más productos ya no están disponibles en esta tienda.');
    const byId = new Map<string, any>(products.map((entry: any) => [entry.products.id.toString(), { ...entry.products, price: Number(entry.price_override ?? entry.products.base_price) }]));
    const items = input.items.map((item) => {
      const product = byId.get(item.productId);
      if (!product) throw new BadRequestException('Producto no disponible.');
      return { product, quantity: item.quantity, subtotal: Math.round(product.price * 100) * item.quantity };
    });
    const totalCents = items.reduce((sum, item) => sum + item.subtotal, 0);
    const lots = await db.wallet_lots.findMany({ where: { user_id: buyer.id, remaining_amount: { gt: 0 }, OR: [{ expires_at: null }, { expires_at: { gt: new Date() } }] }, select: { remaining_amount: true }, orderBy: [{ expires_at: { sort: 'asc', nulls: 'last' } }, { created_at: 'asc' }, { id: 'asc' }] });
    const balanceCents = lots.reduce((sum: number, lot: any) => sum + Math.round(Number(lot.remaining_amount) * 100), 0);
    return { operatorId, storeId, buyer, buyerId: ticket.beneficiary_user_id, credentialId: credential.id, items, totalCents, balanceCents };
  }

  async preview(session: any, eventId: bigint, input: { token: string; storeId: string; items: ItemInput[] }) {
    const data = await this.prepare(this.prisma, session, eventId, input);
    return serialize({ user: { id: data.buyer.id, firstName: data.buyer.first_name, lastName: data.buyer.last_name, photoUrl: data.buyer.media_assets_users_profile_photo_asset_idTomedia_assets?.url ?? null }, availableBalance: (data.balanceCents / 100).toFixed(2), total: (data.totalCents / 100).toFixed(2), sufficientBalance: data.balanceCents >= data.totalCents, items: data.items.map((item: any) => ({ productId: item.product.id, name: item.product.name, quantity: item.quantity, unitPrice: (item.product.price).toFixed(2), subtotal: (item.subtotal / 100).toFixed(2) })) });
  }

  async confirm(session: any, eventId: bigint, input: { token: string; storeId: string; items: ItemInput[]; requestId: string }) {
    return serialize(await this.prisma.$transaction(async (tx) => {
      const data = await this.prepare(tx, session, eventId, input);
      await tx.$queryRaw`SELECT id FROM users WHERE id = ${data.buyerId} FOR UPDATE`;
      const reason = `VENTA_QR:${input.requestId}`;
      const previous = await tx.wallet_transactions.findFirst({ where: { user_id: data.buyerId, event_id: eventId, operator_id: data.operatorId, type: 'COMPRA', reason }, select: { id: true } });
      if (previous) return { duplicate: true, saleId: null, transactionId: previous.id, total: (data.totalCents / 100).toFixed(2) };
      const now = new Date();
      await tx.$queryRaw`SELECT id FROM wallet_lots WHERE user_id = ${data.buyerId} AND remaining_amount > 0 AND (expires_at IS NULL OR expires_at > ${now}) ORDER BY expires_at ASC NULLS LAST, created_at ASC, id ASC FOR UPDATE`;
      const lots = await tx.wallet_lots.findMany({ where: { user_id: data.buyerId, remaining_amount: { gt: 0 }, OR: [{ expires_at: null }, { expires_at: { gt: now } }] }, orderBy: [{ expires_at: { sort: 'asc', nulls: 'last' } }, { created_at: 'asc' }, { id: 'asc' }] });
      const balance = lots.reduce((sum: number, lot: any) => sum + Math.round(Number(lot.remaining_amount) * 100), 0);
      if (balance < data.totalCents) throw new ConflictException('Saldo insuficiente para confirmar la compra.');
      let left = data.totalCents;
      const allocations: Array<{ lotId: bigint; cents: number }> = [];
      for (const lot of lots) {
        if (!left) break;
        const current = Math.round(Number(lot.remaining_amount) * 100);
        const used = Math.min(current, left);
        await tx.wallet_lots.update({ where: { id: lot.id }, data: { remaining_amount: ((current - used) / 100).toFixed(2) } });
        allocations.push({ lotId: lot.id, cents: used });
        left -= used;
      }
      const transaction = await tx.wallet_transactions.create({ data: { user_id: data.buyerId, event_id: eventId, type: 'COMPRA', amount: (-data.totalCents / 100).toFixed(2), operator_id: data.operatorId, reason, status: 'CONFIRMADA' } });
      await tx.transaction_allocations.createMany({ data: allocations.map((allocation) => ({ transaction_id: transaction.id, lot_id: allocation.lotId, amount: (allocation.cents / 100).toFixed(2) })) });
      const sale = await tx.sales.create({ data: { event_id: eventId, store_id: data.storeId, helper_id: data.operatorId, buyer_user_id: data.buyerId, credential_id: data.credentialId, wallet_transaction_id: transaction.id, total: (data.totalCents / 100).toFixed(2), status: 'CONFIRMADA' } });
      await tx.sale_items.createMany({ data: data.items.map((item: any) => ({ sale_id: sale.id, product_id: item.product.id, quantity: item.quantity, unit_price_snapshot: item.product.price.toFixed(2), subtotal: (item.subtotal / 100).toFixed(2) })) });
      return { duplicate: false, saleId: sale.id, transactionId: transaction.id, total: (data.totalCents / 100).toFixed(2) };
    }, { timeout: 30000 }));
  }
}
