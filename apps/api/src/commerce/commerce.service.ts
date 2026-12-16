import { BadRequestException, ConflictException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { createHash } from 'node:crypto';
import { PrismaService } from '../prisma/prisma.service';
import { serialize } from '../common/serialize';
import { assertIdentityComplete } from '../common/identity';
import { recordAudit } from '../audit/audit.service';
import { WalletService } from '../wallet/wallet.service';
import { assertWalletOpen, consumeLots, eventBalance, insufficient, lockWallet, POINTS_PER_BOB, pointsExpiryOf, restoreLots, REVERSAL_WINDOW_MS, walletBalance, walletExpired } from '../wallet/wallet-spending';
import { assertSessionOpen, openCashSession } from '../cash/cash-session';
import { stockProblem, stockStatus, takeStockForSale } from '../business/inventory';
import { requireOperation } from '../common/operation-window';
import { CartLineDto, RefundDto, SaleDto } from './commerce.dto';

type Db = PrismaService | Prisma.TransactionClient;
const cents = (amount: string) => new Prisma.Decimal(amount);

@Injectable()
export class CommerceService {
  constructor(private readonly prisma: PrismaService, private readonly wallet: WalletService) {}

  private actor(session: any): bigint { return BigInt(session.user.id); }

  /**
   * Ayudante de su tienda en el evento. Ver el catálogo y sus ventas no depende del horario; cobrar (`operate`) exige
   * estar dentro de su ventana y que el evento admita ventas.
   */
  private async helper(session: any, eventId: bigint, storeId: bigint, tx: Db = this.prisma, operate = false) {
    const now = new Date();
    const userId = this.actor(session);
    const denied = 'No tienes una asignación activa en esta tienda y evento.';
    const assignment = await tx.helper_assignments.findFirst({ where: { user_id: userId, event_id: eventId, store_id: storeId, status: 'ACTIVA', start_date: { lte: now }, OR: [{ end_date: null }, { end_date: { gt: now } }] }, select: { id: true } });
    const store = await tx.event_stores.findFirst({ where: { event_id: eventId, store_id: storeId, is_active: true }, select: { stores: { select: { business_id: true, name: true } } } });
    if (!assignment || !store) throw new ForbiddenException(denied);
    const role = operate
      ? { id: (await requireOperation(tx, { userId, eventId, roles: ['HELPER'], kind: 'SALE', deniedMessage: denied })).assignmentId }
      : await tx.event_assignments.findFirst({ where: { user_id: userId, event_id: eventId, role: 'HELPER', status: 'ACTIVA' }, select: { id: true } });
    if (!role) throw new ForbiddenException(denied);
    return { ...store.stores, assignmentId: role.id };
  }

  /** Devoluciones: dentro de la ventana del operador; también después del evento mientras el saldo siga vigente. */
  private async refundOperator(session: any, eventId: bigint, tx: Db = this.prisma, operate = true) {
    const denied = 'No tienes una asignación activa de devoluciones en este evento.';
    if (operate) return (await requireOperation(tx, { userId: this.actor(session), eventId, roles: ['REFUND_OPERATOR'], kind: 'REFUND', deniedMessage: denied })).assignmentId;
    const assignment = await tx.event_assignments.findFirst({ where: { user_id: this.actor(session), event_id: eventId, role: 'REFUND_OPERATOR', status: 'ACTIVA' }, select: { id: true } });
    if (!assignment) throw new ForbiddenException(denied);
    return assignment.id;
  }

  async stores(session: any) {
    const now = new Date();
    const rows = await this.prisma.helper_assignments.findMany({ where: { user_id: this.actor(session), status: 'ACTIVA', start_date: { lte: now }, OR: [{ end_date: null }, { end_date: { gt: now } }], events: { event_assignments: { some: { user_id: this.actor(session), role: 'HELPER', status: 'ACTIVA' } } } }, select: { event_id: true, store_id: true, events: { select: { name: true, primary_color: true, accent_color: true } }, stores: { select: { name: true, businesses: { select: { name: true } } } } } });
    return serialize(rows);
  }

  async products(session: any, eventId: bigint, storeId: bigint) {
    const store = await this.helper(session, eventId, storeId);
    const rows = await this.prisma.products.findMany({ where: { business_id: store.business_id, is_active: true, store_products: { some: { store_id: storeId, is_available: true } } }, select: { id: true, name: true, description: true, base_price: true, store_products: { where: { store_id: storeId }, select: { price_override: true } }, store_inventory: { where: { event_id: eventId, store_id: storeId }, select: { stock_quantity: true, low_stock_threshold: true, is_active: true } } }, orderBy: { name: 'asc' } });
    return serialize(rows.map(row => {
      const inventory = row.store_inventory[0];
      const status = stockStatus(inventory);
      return { id: row.id, name: row.name, description: row.description, price: row.store_products[0]?.price_override ?? row.base_price, stockStatus: status, stock: status === 'SIN_CONTROL' ? null : inventory!.stock_quantity };
    }));
  }

  /** Recalcula el carrito con precios del servidor; el precio enviado por el cliente nunca se usa. */
  private async cart(tx: Db, storeId: bigint, lines: CartLineDto[], businessId: bigint) {
    if (!lines.length || lines.length > 30 || lines.some(line => !Number.isInteger(line.quantity) || line.quantity < 1 || line.quantity > 100)) throw new BadRequestException('Carrito inválido.');
    const ids = lines.map(line => BigInt(line.productId));
    if (new Set(ids.map(String)).size !== ids.length) throw new BadRequestException('El carrito tiene productos duplicados.');
    const products = await tx.products.findMany({ where: { id: { in: ids }, business_id: businessId, is_active: true, store_products: { some: { store_id: storeId, is_available: true } } }, select: { id: true, name: true, base_price: true, store_products: { where: { store_id: storeId }, select: { price_override: true } } } });
    if (products.length !== ids.length) throw new ConflictException('Un producto ya no está disponible en esta tienda.');
    const byId = new Map(products.map(product => [product.id.toString(), product]));
    const items = lines.map(line => {
      const product = byId.get(line.productId)!;
      const price = product.store_products[0]?.price_override ?? product.base_price;
      return { productId: product.id, name: product.name, quantity: line.quantity, price, subtotal: price.mul(line.quantity) };
    });
    const total = items.reduce((sum, item) => sum.plus(item.subtotal), cents('0'));
    if (total.lte(0)) throw new BadRequestException('El total de la venta debe ser mayor que cero.');
    return { items, total };
  }

  async previewSale(session: any, eventId: bigint, storeId: bigint, token: string, lines: CartLineDto[]) {
    const store = await this.helper(session, eventId, storeId, this.prisma, true);
    return this.prisma.$transaction(async tx => {
      const { user, event } = await this.wallet.resolve(tx, eventId, token);
      assertIdentityComplete(user, { photo: true, subject: 'holder' });
      const { items, total } = await this.cart(tx, storeId, lines, store.business_id);
      const balance = await eventBalance(tx, user.id, eventId);
      return serialize({ name: `${user.first_name} ${user.last_name}`, photoUrl: user.media_assets_users_profile_photo_asset_idTomedia_assets?.url ?? null, balance: balance.toFixed(2), total: total.toFixed(2), items, enough: balance.gte(total), expired: walletExpired(event), stockIssue: await stockProblem(tx, eventId, storeId, items) });
    });
  }

  /** venta + partidas + COMPRA en la billetera del evento + lotes + stock + auditoría: todo o nada. */
  async sale(session: any, eventId: bigint, storeId: bigint, dto: SaleDto) {
    const fingerprint = createHash('sha256').update(JSON.stringify({ eventId: String(eventId), storeId: String(storeId), token: dto.token, lines: dto.lines })).digest('hex');
    return this.prisma.$transaction(async tx => {
      const store = await this.helper(session, eventId, storeId, tx, true);
      const { credential, user, event } = await this.wallet.resolve(tx, eventId, dto.token, true);
      assertIdentityComplete(user, { photo: true, subject: 'holder' });
      const wallet = await lockWallet(tx, user.id, eventId);
      const existing = await tx.wallet_transactions.findUnique({ where: { operation_key: dto.operationKey } });
      if (existing) {
        if (existing.type !== 'COMPRA' || existing.user_id !== user.id || existing.event_id !== eventId || existing.operator_id !== this.actor(session) || existing.reason !== fingerprint) throw new ConflictException('Esta operación ya pertenece a otro cobro.');
        const saved = await tx.sales.findFirst({ where: { wallet_transaction_id: existing.id }, select: { id: true, total: true } });
        if (!saved) throw new ConflictException('La venta anterior no está disponible.');
        return { saleId: String(saved.id), total: saved.total.toFixed(2), balance: (await walletBalance(tx, wallet.id)).toFixed(2), repeated: true };
      }
      assertWalletOpen(event, wallet);
      const { items, total } = await this.cart(tx, storeId, dto.lines, store.business_id);
      // El stock se informa antes que el saldo: es un problema del carrito, no del comprador.
      const shortage = await stockProblem(tx, eventId, storeId, items);
      if (shortage) throw new ConflictException({ statusCode: 409, code: 'STOCK_INSUFICIENTE', message: shortage });
      const balance = await walletBalance(tx, wallet.id);
      if (balance.lt(total)) throw insufficient(balance, total, 'Total');
      const entry = await tx.wallet_transactions.create({ data: { user_id: user.id, event_id: eventId, wallet_id: wallet.id, operator_id: this.actor(session), type: 'COMPRA', amount: total.negated(), operation_key: dto.operationKey, reason: fingerprint } });
      const sale = await tx.sales.create({ data: { event_id: eventId, store_id: storeId, helper_id: this.actor(session), buyer_user_id: user.id, credential_id: credential.id, wallet_transaction_id: entry.id, total } });
      await tx.sale_items.createMany({ data: items.map(item => ({ sale_id: sale.id, product_id: item.productId, quantity: item.quantity, unit_price_snapshot: item.price, subtotal: item.subtotal })) });
      await takeStockForSale(tx, { eventId, storeId, saleId: sale.id, actorId: this.actor(session), items });
      await consumeLots(tx, wallet.id, entry.id, total);
      await recordAudit(tx, { eventId, actorUserId: this.actor(session), actorAssignmentId: store.assignmentId, action: 'VENTA', entityType: 'SALE', entityId: sale.id, result: 'SUCCESS', metadata: { storeId: storeId.toString(), total: total.toFixed(2), items: items.length } });
      return { saleId: String(sale.id), total: total.toFixed(2), balance: (await walletBalance(tx, wallet.id)).toFixed(2), repeated: false };
    });
  }

  /** Últimas ventas del propio ayudante en la tienda, sin datos personales del comprador. */
  async helperSales(session: any, eventId: bigint, storeId: bigint) {
    await this.helper(session, eventId, storeId);
    const rows = await this.prisma.sales.findMany({ where: { event_id: eventId, store_id: storeId, helper_id: this.actor(session) }, select: { id: true, total: true, created_at: true, sale_items: { select: { quantity: true, products: { select: { name: true } } } } }, orderBy: { id: 'desc' }, take: 20 });
    const [summary] = await this.prisma.$queryRaw<{ total: Prisma.Decimal | null; count: number }[]>`SELECT SUM(total) AS total, COUNT(*)::int AS count FROM sales WHERE event_id = ${eventId} AND store_id = ${storeId} AND helper_id = ${this.actor(session)}`;
    return serialize({ total: (summary?.total ?? cents('0')).toFixed(2), count: summary?.count ?? 0, sales: rows });
  }

  async businessSales(session: any, eventId: bigint, businessId: bigint, storeId?: bigint) {
    await this.assertBusiness(session, eventId, businessId);
    const where = { event_id: eventId, stores: { business_id: businessId }, ...(storeId ? { store_id: storeId } : {}) };
    const rows = await this.prisma.sales.findMany({ where, select: { id: true, total: true, created_at: true, stores: { select: { id: true, name: true } }, users_sales_helper_idTousers: { select: { id: true, first_name: true, last_name: true } }, sale_items: { select: { quantity: true, unit_price_snapshot: true, subtotal: true, products: { select: { id: true, name: true } } } } }, orderBy: { id: 'desc' }, take: 100 });
    return serialize(rows);
  }

  private async assertBusiness(session: any, eventId: bigint, businessId: bigint) {
    const now = new Date();
    const role = await this.prisma.event_assignments.findFirst({ where: { event_id: eventId, user_id: this.actor(session), role: 'BUSINESS_USER', status: 'ACTIVA', start_date: { lte: now }, OR: [{ end_date: null }, { end_date: { gt: now } }] }, select: { id: true } });
    const link = await this.prisma.event_businesses.findFirst({ where: { event_id: eventId, business_id: businessId, businesses: { business_memberships: { some: { user_id: this.actor(session), role: 'BUSINESS_USER' } } } }, select: { id: true } });
    if (!role || !link) throw new ForbiddenException('No perteneces a este negocio del evento.');
  }

  async metrics(session: any, eventId: bigint, businessId: bigint, storeId?: bigint) {
    await this.assertBusiness(session, eventId, businessId);
    const storeFilter = storeId ? Prisma.sql`AND sale.store_id = ${storeId}` : Prisma.empty;
    const [totals, stores, helpers, products, hourly] = await Promise.all([
      this.prisma.$queryRaw<{ total: Prisma.Decimal; count: number }[]>(Prisma.sql`SELECT COALESCE(SUM(sale.total), 0) AS total, COUNT(*)::int AS count FROM sales AS sale JOIN stores AS store ON store.id = sale.store_id WHERE sale.event_id = ${eventId} AND store.business_id = ${businessId} ${storeFilter}`),
      this.prisma.$queryRaw<{ store_id: bigint; total: Prisma.Decimal; count: number }[]>(Prisma.sql`SELECT sale.store_id, SUM(sale.total) AS total, COUNT(*)::int AS count FROM sales AS sale JOIN stores AS store ON store.id = sale.store_id WHERE sale.event_id = ${eventId} AND store.business_id = ${businessId} ${storeFilter} GROUP BY sale.store_id ORDER BY total DESC`),
      this.prisma.$queryRaw<{ helper_id: bigint; total: Prisma.Decimal; count: number }[]>(Prisma.sql`SELECT sale.helper_id, SUM(sale.total) AS total, COUNT(*)::int AS count FROM sales AS sale JOIN stores AS store ON store.id = sale.store_id WHERE sale.event_id = ${eventId} AND store.business_id = ${businessId} ${storeFilter} GROUP BY sale.helper_id ORDER BY total DESC`),
      this.prisma.$queryRaw<{ product_id: bigint; subtotal: Prisma.Decimal; quantity: number }[]>(Prisma.sql`SELECT item.product_id, SUM(item.subtotal) AS subtotal, SUM(item.quantity)::int AS quantity FROM sale_items AS item JOIN sales AS sale ON sale.id = item.sale_id JOIN stores AS store ON store.id = sale.store_id WHERE sale.event_id = ${eventId} AND store.business_id = ${businessId} ${storeFilter} GROUP BY item.product_id ORDER BY subtotal DESC`),
      this.prisma.$queryRaw<{ hour: Date; total: Prisma.Decimal; count: number }[]>(Prisma.sql`SELECT date_trunc('hour', sale.created_at) AS hour, SUM(sale.total) AS total, COUNT(*)::int AS count FROM sales AS sale JOIN stores AS store ON store.id = sale.store_id WHERE sale.event_id = ${eventId} AND store.business_id = ${businessId} ${storeFilter} GROUP BY 1 ORDER BY 1 DESC LIMIT 24`),
    ]);
    return serialize({ total: totals[0]?.total ?? cents('0'), count: totals[0]?.count ?? 0, stores, helpers, products, hourly: hourly.reverse() });
  }

  async previewRefund(session: any, eventId: bigint, token: string) {
    await this.refundOperator(session, eventId);
    return this.prisma.$transaction(async tx => {
      const { user, event } = await this.wallet.resolve(tx, eventId, token);
      assertIdentityComplete(user, { photo: true, subject: 'holder' });
      const balance = await eventBalance(tx, user.id, eventId);
      return { name: `${user.first_name} ${user.last_name}`, photoUrl: user.media_assets_users_profile_photo_asset_idTomedia_assets?.url ?? null, documentHint: user.document_number ? `•••${user.document_number.slice(-3)}` : null, balance: balance.toFixed(2), pointsPerBob: POINTS_PER_BOB, expiresAt: pointsExpiryOf(event).toISOString(), expired: walletExpired(event) };
    });
  }

  async refund(session: any, eventId: bigint, dto: RefundDto) {
    const amount = cents(dto.amount);
    if (amount.lte(0) || amount.gt(10000)) throw new BadRequestException('Monto inválido.');
    return this.prisma.$transaction(async tx => {
      const assignmentId = await this.refundOperator(session, eventId, tx);
      const { user, event } = await this.wallet.resolve(tx, eventId, dto.token, true);
      assertIdentityComplete(user, { photo: true, subject: 'holder' });
      const wallet = await lockWallet(tx, user.id, eventId);
      const points = amount.mul(POINTS_PER_BOB);
      const existing = await tx.wallet_transactions.findUnique({ where: { operation_key: dto.operationKey } });
      if (existing) {
        if (existing.type !== 'DEVOLUCION' || existing.user_id !== user.id || existing.event_id !== eventId || existing.operator_id !== this.actor(session) || !existing.amount.eq(points.negated())) throw new ConflictException('Esta operación ya pertenece a otra devolución.');
        return { transactionId: String(existing.id), amount: amount.toFixed(2), balance: (await walletBalance(tx, wallet.id)).toFixed(2), createdAt: existing.created_at.toISOString(), repeated: true };
      }
      assertWalletOpen(event, wallet);
      const balance = await walletBalance(tx, wallet.id);
      if (balance.lt(points)) throw insufficient(balance, points, 'Devolución');
      const cashSessionId = await openCashSession(tx, eventId, this.actor(session), 'REFUND_OPERATOR');
      const entry = await tx.wallet_transactions.create({ data: { user_id: user.id, event_id: eventId, wallet_id: wallet.id, cash_session_id: cashSessionId, operator_id: this.actor(session), type: 'DEVOLUCION', amount: points.negated(), operation_key: dto.operationKey, reason: 'Entrega presencial en efectivo' } });
      await tx.refunds.create({ data: { event_id: eventId, user_id: user.id, operator_id: this.actor(session), wallet_transaction_id: entry.id, amount } });
      await consumeLots(tx, wallet.id, entry.id, points);
      await recordAudit(tx, { eventId, actorUserId: this.actor(session), actorAssignmentId: assignmentId, action: 'DEVOLUCION', entityType: 'WALLET_TRANSACTION', entityId: entry.id, result: 'SUCCESS', metadata: { walletId: wallet.id.toString(), amount: amount.toFixed(2), cashSessionId: cashSessionId.toString() } });
      return { transactionId: String(entry.id), amount: amount.toFixed(2), balance: (await walletBalance(tx, wallet.id)).toFixed(2), createdAt: entry.created_at.toISOString(), repeated: false };
    });
  }

  async reverseRefund(session: any, eventId: bigint, transactionId: bigint) {
    return this.prisma.$transaction(async tx => {
      const assignmentId = await this.refundOperator(session, eventId, tx, false);
      const original = await tx.wallet_transactions.findFirst({ where: { id: transactionId, event_id: eventId, operator_id: this.actor(session), type: 'DEVOLUCION' } });
      if (!original) throw new NotFoundException('Devolución no encontrada en tu operación.');
      const wallet = await lockWallet(tx, original.user_id, eventId);
      const prior = await tx.wallet_transactions.findFirst({ where: { type: 'REVERSION', related_transaction_id: original.id } });
      if (prior) return { transactionId: String(prior.id), balance: (await walletBalance(tx, wallet.id)).toFixed(2), repeated: true };
      if (Date.now() - original.created_at.getTime() > REVERSAL_WINDOW_MS) throw new ConflictException('El plazo de reversión de 30 segundos terminó.');
      await assertSessionOpen(tx, original.cash_session_id);
      const inverse = await tx.wallet_transactions.create({ data: { user_id: original.user_id, event_id: eventId, wallet_id: wallet.id, cash_session_id: original.cash_session_id, operator_id: this.actor(session), type: 'REVERSION', amount: original.amount.negated(), related_transaction_id: original.id, reason: 'Reversión de devolución presencial' } });
      await restoreLots(tx, original.id, inverse.id);
      await recordAudit(tx, { eventId, actorUserId: this.actor(session), actorAssignmentId: assignmentId, action: 'DEVOLUCION_REVERTIDA', entityType: 'WALLET_TRANSACTION', entityId: inverse.id, result: 'SUCCESS', metadata: { originalId: original.id.toString() } });
      return { transactionId: String(inverse.id), balance: (await walletBalance(tx, wallet.id)).toFixed(2), repeated: false };
    });
  }
}
