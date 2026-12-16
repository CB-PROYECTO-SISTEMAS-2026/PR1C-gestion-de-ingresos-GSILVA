import { BadRequestException, ConflictException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { serialize } from '../common/serialize';
import { idOf } from '../event-management/event-management.service';
import { recordAudit } from '../audit/audit.service';
import { HelperDto, InventorySettingsDto, ProductDto, ProductUpdateDto, StockMovementDto, StoreDto, UpdateStoreDto, StoreProductDto } from './business.dto';
import { stockStatus } from './inventory';
import { boliviaMidnight } from '../reports/reports.service';

@Injectable()
export class BusinessService {
  constructor(private readonly prisma: PrismaService) {}

  private userId(session: any) { return BigInt(session.user.id); }

  private async assertEventRole(session: any, eventId: bigint, tx: Prisma.TransactionClient | PrismaService = this.prisma) {
    const current = session?.currentAssignment;
    if (current?.role !== 'BUSINESS_USER' || current.events?.id !== eventId.toString()) throw new ForbiddenException('Selecciona tu asignación de negocio para este evento.');
    const now = new Date();
    const assignment = await tx.event_assignments.findFirst({ where: { id: BigInt(current.id), user_id: this.userId(session), event_id: eventId, role: 'BUSINESS_USER', status: 'ACTIVA', start_date: { lte: now }, OR: [{ end_date: null }, { end_date: { gt: now } }] }, select: { id: true } });
    if (!assignment) throw new ForbiddenException('Tu asignación de negocio ya no está activa.');
  }

  private async assertBusiness(session: any, eventId: bigint, businessId: bigint, tx: Prisma.TransactionClient | PrismaService = this.prisma) {
    await this.assertEventRole(session, eventId, tx);
    const link = await tx.event_businesses.findFirst({ where: { event_id: eventId, business_id: businessId, businesses: { business_memberships: { some: { user_id: this.userId(session), role: 'BUSINESS_USER' } } } }, select: { id: true } });
    if (!link) throw new ForbiddenException('No perteneces a este negocio del evento.');
  }

  async businesses(session: any, eventId: bigint) {
    await this.assertEventRole(session, eventId);
    return serialize(await this.prisma.event_businesses.findMany({ where: { event_id: eventId, businesses: { business_memberships: { some: { user_id: this.userId(session), role: 'BUSINESS_USER' } } } }, select: { business_id: true, businesses: { select: { id: true, name: true, stores: { where: { event_stores: { some: { event_id: eventId } } }, select: { id: true, name: true, event_stores: { where: { event_id: eventId }, select: { is_active: true } } } } } } } }));
  }

  async createStore(session: any, eventId: bigint, businessId: bigint, dto: StoreDto) {
    return serialize(await this.prisma.$transaction(async tx => {
      await this.assertBusiness(session, eventId, businessId, tx);
      const store = await tx.stores.create({ data: { business_id: businessId, name: this.name(dto.name) } });
      await tx.event_stores.create({ data: { event_id: eventId, store_id: store.id } });
      const products = await tx.products.findMany({ where: { business_id: businessId }, select: { id: true } });
      if (products.length) await tx.store_products.createMany({ data: products.map(product => ({ store_id: store.id, product_id: product.id })) });
      return store;
    }, { maxWait: 10_000, timeout: 25_000 }));
  }

  async updateStore(session: any, eventId: bigint, businessId: bigint, storeId: bigint, dto: UpdateStoreDto) {
    if (dto.name === undefined && dto.isActive === undefined) throw new BadRequestException('Indica un cambio.');
    return this.prisma.$transaction(async tx => {
      await this.assertBusiness(session, eventId, businessId, tx);
      const store = await tx.stores.findFirst({ where: { id: storeId, business_id: businessId, event_stores: { some: { event_id: eventId } } }, select: { id: true } });
      if (!store) throw new NotFoundException('Tienda no encontrada en este evento.');
      if (dto.name !== undefined) await tx.stores.update({ where: { id: storeId }, data: { name: this.name(dto.name) } });
      if (dto.isActive !== undefined) await tx.event_stores.update({ where: { event_id_store_id: { event_id: eventId, store_id: storeId } }, data: { is_active: dto.isActive } });
      return { id: String(storeId), name: dto.name, is_active: dto.isActive };
    }, { maxWait: 10_000, timeout: 25_000 });
  }

  async storeProduct(session: any, eventId: bigint, businessId: bigint, storeId: bigint, productId: bigint, dto: StoreProductDto) {
    await this.assertBusiness(session, eventId, businessId);
    const store = await this.prisma.event_stores.findFirst({ where: { event_id: eventId, store_id: storeId, stores: { business_id: businessId } }, select: { id: true } });
    const product = await this.prisma.products.findFirst({ where: { id: productId, business_id: businessId }, select: { id: true } });
    if (!store || !product) throw new NotFoundException('Producto o tienda ajenos al negocio.');
    const price = dto.priceOverride !== undefined ? this.price(dto.priceOverride) : undefined;
    return serialize(await this.prisma.store_products.upsert({ where: { store_id_product_id: { store_id: storeId, product_id: productId } }, create: { store_id: storeId, product_id: productId, is_available: dto.isAvailable, price_override: price ?? null }, update: { is_available: dto.isAvailable, ...(price !== undefined ? { price_override: price } : {}) } }));
  }

  private price(value: string) {
    if (!/^\d{1,5}(\.\d{1,2})?$/.test(value)) throw new BadRequestException('Precio inválido.');
    const price = new Prisma.Decimal(value);
    if (price.lte(0) || price.gt(10000)) throw new BadRequestException('El precio debe estar entre 0.01 y 10000 puntos.');
    return price;
  }

  private name(value: string) {
    const name = value?.trim();
    if (!name || name.length < 2) throw new BadRequestException('El nombre requiere al menos 2 caracteres.');
    return name;
  }

  async products(session: any, eventId: bigint, businessId: bigint) {
    await this.assertBusiness(session, eventId, businessId);
    return serialize(await this.prisma.products.findMany({ where: { business_id: businessId }, select: { id: true, name: true, description: true, base_price: true, is_active: true, created_at: true, updated_at: true, store_products: { where: { stores: { event_stores: { some: { event_id: eventId } } } }, select: { store_id: true, is_available: true, price_override: true } } }, orderBy: { created_at: 'desc' } }));
  }

  /** Crea el producto en todas las tiendas del evento; con `initialStock` queda bajo control de stock desde el inicio. */
  async createProduct(session: any, eventId: bigint, businessId: bigint, dto: ProductDto) {
    if (dto.initialStock !== undefined && (!Number.isInteger(dto.initialStock) || dto.initialStock < 0 || dto.initialStock > 100_000)) throw new BadRequestException('El stock inicial debe ser un entero entre 0 y 100000.');
    return serialize(await this.prisma.$transaction(async tx => {
      await this.assertBusiness(session, eventId, businessId, tx);
      const row = await tx.products.create({ data: { business_id: businessId, name: this.name(dto.name), description: dto.description?.trim() || null, base_price: this.price(dto.pricePoints), is_active: dto.isActive ?? true } });
      const stores = await tx.event_stores.findMany({ where: { event_id: eventId, stores: { business_id: businessId } }, select: { store_id: true } });
      if (stores.length) await tx.store_products.createMany({ data: stores.map(store => ({ store_id: store.store_id, product_id: row.id })), skipDuplicates: true });
      if (dto.initialStock !== undefined) {
        for (const store of stores) {
          const inventory = await tx.store_inventory.create({ data: { event_id: eventId, store_id: store.store_id, product_id: row.id, stock_quantity: dto.initialStock, low_stock_threshold: dto.lowStockThreshold ?? 10 } });
          await tx.inventory_movements.create({ data: { inventory_id: inventory.id, type: 'INITIAL', quantity_delta: dto.initialStock, quantity_after: dto.initialStock, actor_user_id: this.userId(session), reason: 'Stock inicial al crear el producto' } });
        }
      }
      return row;
    }, { maxWait: 10_000, timeout: 25_000 }));
  }

  /** Inventario por tienda del evento: precio efectivo, stock, umbral y estado (DISPONIBLE / STOCK_BAJO / AGOTADO / SIN_CONTROL). */
  async inventory(session: any, eventId: bigint, businessId: bigint) {
    await this.assertBusiness(session, eventId, businessId);
    const [stores, products, rows] = await Promise.all([
      this.prisma.stores.findMany({ where: { business_id: businessId, event_stores: { some: { event_id: eventId } } }, select: { id: true, name: true, event_stores: { where: { event_id: eventId }, select: { is_active: true } } }, orderBy: { name: 'asc' } }),
      this.prisma.products.findMany({ where: { business_id: businessId }, select: { id: true, name: true, base_price: true, is_active: true, store_products: { select: { store_id: true, is_available: true, price_override: true } } }, orderBy: { name: 'asc' } }),
      this.prisma.store_inventory.findMany({ where: { event_id: eventId, stores: { business_id: businessId } }, select: { id: true, store_id: true, product_id: true, stock_quantity: true, low_stock_threshold: true, is_active: true, updated_at: true } }),
    ]);
    const items = stores.flatMap(store => products.map(product => {
      const link = product.store_products.find(sp => sp.store_id === store.id);
      const inventory = rows.find(r => r.store_id === store.id && r.product_id === product.id);
      return { storeId: store.id, storeName: store.name, storeActive: store.event_stores[0]?.is_active ?? false, productId: product.id, productName: product.name, productActive: product.is_active, available: link?.is_available ?? false, price: link?.price_override ?? product.base_price, inventoryId: inventory?.id ?? null, stock: inventory?.stock_quantity ?? null, threshold: inventory?.low_stock_threshold ?? 10, tracked: !!inventory?.is_active, status: stockStatus(inventory), updatedAt: inventory?.updated_at ?? null };
    }));
    return serialize({ items, alerts: { low: items.filter(i => i.status === 'STOCK_BAJO').length, out: items.filter(i => i.status === 'AGOTADO').length } });
  }

  /**
   * Movimiento de stock con historial. RESTOCK suma, ADJUSTMENT aplica un delta con signo (mermas, roturas),
   * CORRECTION fija el conteo físico. Nunca deja stock negativo; la fila se bloquea frente a ventas simultáneas.
   */
  async moveStock(session: any, eventId: bigint, businessId: bigint, storeId: bigint, productId: bigint, dto: StockMovementDto) {
    if (!Number.isInteger(dto.quantity) || Math.abs(dto.quantity) > 100_000) throw new BadRequestException('Cantidad inválida.');
    if (dto.type === 'RESTOCK' && dto.quantity <= 0) throw new BadRequestException('La reposición debe sumar al menos 1 unidad.');
    if (dto.type === 'CORRECTION' && dto.quantity < 0) throw new BadRequestException('El conteo físico no puede ser negativo.');
    if (dto.type === 'ADJUSTMENT' && dto.quantity === 0) throw new BadRequestException('El ajuste no puede ser 0.');
    if (dto.type !== 'RESTOCK' && (dto.reason?.trim().length ?? 0) < 4) throw new BadRequestException('Indica el motivo del ajuste.');
    return serialize(await this.prisma.$transaction(async tx => {
      await this.assertBusiness(session, eventId, businessId, tx);
      const store = await tx.event_stores.findFirst({ where: { event_id: eventId, store_id: storeId, stores: { business_id: businessId } }, select: { id: true } });
      const product = await tx.products.findFirst({ where: { id: productId, business_id: businessId }, select: { id: true } });
      if (!store || !product) throw new NotFoundException('Producto o tienda ajenos al negocio.');
      await tx.$executeRaw`INSERT INTO store_inventory (event_id, store_id, product_id, stock_quantity, low_stock_threshold) VALUES (${eventId}, ${storeId}, ${productId}, 0, ${dto.lowStockThreshold ?? 10}) ON CONFLICT (event_id, store_id, product_id) DO NOTHING`;
      const [row] = await tx.$queryRaw<{ id: bigint; stock_quantity: number; is_active: boolean }[]>`SELECT id, stock_quantity, is_active FROM store_inventory WHERE event_id = ${eventId} AND store_id = ${storeId} AND product_id = ${productId} FOR UPDATE`;
      const next = dto.type === 'CORRECTION' ? dto.quantity : row.stock_quantity + dto.quantity;
      if (next < 0) throw new ConflictException(`El ajuste dejaría stock negativo (actual: ${row.stock_quantity}).`);
      const hasHistory = await tx.inventory_movements.count({ where: { inventory_id: row.id } });
      const type = !hasHistory && dto.type !== 'ADJUSTMENT' ? 'INITIAL' : dto.type;
      const updated = await tx.store_inventory.update({ where: { id: row.id }, data: { stock_quantity: next, is_active: true, ...(dto.lowStockThreshold !== undefined ? { low_stock_threshold: dto.lowStockThreshold } : {}), updated_at: new Date() } });
      await tx.inventory_movements.create({ data: { inventory_id: row.id, type, quantity_delta: next - row.stock_quantity, quantity_after: next, actor_user_id: this.userId(session), reason: dto.reason?.trim() || null } });
      await recordAudit(tx, { eventId, actorUserId: this.userId(session), action: `STOCK_${type}`, entityType: 'STORE_INVENTORY', entityId: row.id, result: 'SUCCESS', reason: dto.reason?.trim() || null, metadata: { storeId: storeId.toString(), productId: productId.toString(), before: row.stock_quantity, after: next } });
      return { ...updated, status: stockStatus(updated) };
    }));
  }

  async updateInventory(session: any, eventId: bigint, businessId: bigint, storeId: bigint, productId: bigint, dto: InventorySettingsDto) {
    if (dto.lowStockThreshold !== undefined && (!Number.isInteger(dto.lowStockThreshold) || dto.lowStockThreshold < 0 || dto.lowStockThreshold > 100_000)) throw new BadRequestException('Umbral inválido.');
    return serialize(await this.prisma.$transaction(async tx => {
      await this.assertBusiness(session, eventId, businessId, tx);
      const row = await tx.store_inventory.findFirst({ where: { event_id: eventId, store_id: storeId, product_id: productId, stores: { business_id: businessId } }, select: { id: true } });
      if (!row) throw new NotFoundException('Configura primero el stock de este producto en la tienda.');
      const updated = await tx.store_inventory.update({ where: { id: row.id }, data: { ...(dto.lowStockThreshold !== undefined ? { low_stock_threshold: dto.lowStockThreshold } : {}), ...(dto.isActive !== undefined ? { is_active: dto.isActive } : {}), updated_at: new Date() } });
      return { ...updated, status: stockStatus(updated) };
    }));
  }

  async stockMovements(session: any, eventId: bigint, businessId: bigint, inventoryId: bigint) {
    await this.assertBusiness(session, eventId, businessId);
    const row = await this.prisma.store_inventory.findFirst({ where: { id: inventoryId, event_id: eventId, stores: { business_id: businessId } }, select: { id: true } });
    if (!row) throw new NotFoundException('Inventario no encontrado.');
    return serialize(await this.prisma.inventory_movements.findMany({ where: { inventory_id: inventoryId }, orderBy: { id: 'desc' }, take: 100, select: { id: true, type: true, quantity_delta: true, quantity_after: true, reason: true, sale_id: true, created_at: true, users: { select: { first_name: true, last_name: true } } } }));
  }

  /** Panel del negocio: cifras reales del evento para su negocio. */
  async overview(session: any, eventId: bigint, businessId: bigint) {
    await this.assertBusiness(session, eventId, businessId);
    const startOfDay = boliviaMidnight(new Date());
    const [sales, today, stores, products, helpers, inventory, settlement] = await Promise.all([
      this.prisma.$queryRaw<{ total: Prisma.Decimal | null; count: number }[]>`SELECT SUM(s.total) AS total, COUNT(*)::int AS count FROM sales s JOIN stores st ON st.id = s.store_id WHERE s.event_id = ${eventId} AND st.business_id = ${businessId}`,
      this.prisma.$queryRaw<{ total: Prisma.Decimal | null; count: number }[]>`SELECT SUM(s.total) AS total, COUNT(*)::int AS count FROM sales s JOIN stores st ON st.id = s.store_id WHERE s.event_id = ${eventId} AND st.business_id = ${businessId} AND s.created_at >= ${startOfDay}`,
      this.prisma.event_stores.count({ where: { event_id: eventId, is_active: true, stores: { business_id: businessId } } }),
      this.prisma.products.count({ where: { business_id: businessId, is_active: true } }),
      this.prisma.helper_assignments.count({ where: { event_id: eventId, status: 'ACTIVA', stores: { business_id: businessId } } }),
      this.prisma.store_inventory.findMany({ where: { event_id: eventId, is_active: true, stores: { business_id: businessId } }, select: { stock_quantity: true, low_stock_threshold: true, is_active: true, products: { select: { name: true } }, stores: { select: { name: true } } } }),
      this.prisma.business_settlements.findFirst({ where: { event_id: eventId, business_id: businessId }, orderBy: { id: 'desc' }, select: { code: true, status: true, net_payable: true } }),
    ]);
    const alerts = inventory.map(row => ({ product: row.products.name, store: row.stores.name, stock: row.stock_quantity, status: stockStatus(row) })).filter(row => row.status === 'STOCK_BAJO' || row.status === 'AGOTADO');
    return serialize({ sales: { points: (sales[0]?.total ?? new Prisma.Decimal(0)).toFixed(2), count: sales[0]?.count ?? 0 }, today: { points: (today[0]?.total ?? new Prisma.Decimal(0)).toFixed(2), count: today[0]?.count ?? 0 }, stores, products, helpers, alerts, settlement });
  }

  async updateProduct(session: any, eventId: bigint, businessId: bigint, productId: bigint, dto: ProductUpdateDto) {
    await this.assertBusiness(session, eventId, businessId);
    if (!Object.keys(dto).length) throw new BadRequestException('Indica un cambio.');
    const changed = await this.prisma.products.updateMany({ where: { id: productId, business_id: businessId }, data: {
      ...(dto.name !== undefined ? { name: this.name(dto.name) } : {}),
      ...(dto.description !== undefined ? { description: dto.description.trim() || null } : {}),
      ...(dto.pricePoints !== undefined ? { base_price: this.price(dto.pricePoints) } : {}),
      ...(dto.isActive !== undefined ? { is_active: dto.isActive } : {}), updated_at: new Date(),
    } });
    if (!changed.count) throw new NotFoundException('Producto no encontrado en este negocio.');
    return serialize(await this.prisma.products.findUniqueOrThrow({ where: { id: productId } }));
  }

  async helpers(session: any, eventId: bigint, businessId: bigint) {
    await this.assertBusiness(session, eventId, businessId);
    return serialize(await this.prisma.helper_assignments.findMany({ where: { event_id: eventId, stores: { business_id: businessId } }, select: { id: true, user_id: true, store_id: true, status: true, start_date: true, end_date: true, stores: { select: { id: true, name: true } }, users: { select: { id: true, first_name: true, last_name: true } } }, orderBy: { start_date: 'desc' }, take: 100 }));
  }

  async candidates(session: any, eventId: bigint, businessId: bigint, query: string) {
    await this.assertBusiness(session, eventId, businessId);
    const q = query?.trim();
    if (!q || q.length < 2) throw new BadRequestException('Escribe al menos 2 caracteres.');
    return serialize(await this.prisma.users.findMany({ where: { status: 'ACTIVE', business_memberships: { some: { business_id: businessId, role: 'HELPER' } }, event_assignments: { some: { role: 'HELPER', status: 'ACTIVA' } }, OR: [ { first_name: { contains: q, mode: 'insensitive' } }, { last_name: { contains: q, mode: 'insensitive' } }, { email: { contains: q, mode: 'insensitive' } } ] }, select: { id: true, first_name: true, last_name: true, email: true }, take: 20, orderBy: { first_name: 'asc' } }));
  }

  private async assertStore(tx: Prisma.TransactionClient, eventId: bigint, businessId: bigint, storeId: bigint) {
    const store = await tx.event_stores.findFirst({ where: { event_id: eventId, store_id: storeId, is_active: true, stores: { business_id: businessId } }, select: { id: true } });
    if (!store) throw new BadRequestException('La tienda no pertenece a tu negocio en este evento.');
  }

  async assignHelper(session: any, eventId: bigint, businessId: bigint, dto: HelperDto) {
    const userId = idOf(dto.userId), storeId = idOf(dto.storeId);
    return serialize(await this.prisma.$transaction(async tx => {
      await this.assertBusiness(session, eventId, businessId, tx);
      await this.assertStore(tx, eventId, businessId, storeId);
      await tx.$queryRaw`SELECT id FROM users WHERE id = ${userId} FOR UPDATE`;
      const user = await tx.users.findUnique({ where: { id: userId }, select: { status: true } });
      if (user?.status !== 'ACTIVE') throw new NotFoundException('Ayudante activo no encontrado.');
      const helperRole = await tx.event_assignments.findFirst({ where: { user_id: userId, role: 'HELPER', status: 'ACTIVA' }, select: { id: true } });
      if (!helperRole) throw new ForbiddenException('La cuenta no tiene rol de ayudante activo.');
      const membership = await tx.business_memberships.findUnique({ where: { business_id_user_id: { business_id: businessId, user_id: userId } }, select: { role: true } });
      if (membership?.role !== 'HELPER') throw new ForbiddenException('La cuenta no está vinculada a este negocio como ayudante.');
      const active = await tx.helper_assignments.findFirst({ where: { event_id: eventId, user_id: userId, status: 'ACTIVA' } });
      if (active) {
        if (active.store_id === storeId) return active;
        throw new ConflictException('El ayudante ya tiene una tienda. Usa Mover para conservar el historial.');
      }
      const assignment = await tx.event_assignments.findFirst({ where: { event_id: eventId, user_id: userId, role: 'HELPER', status: 'ACTIVA' } });
      if (!assignment) await tx.event_assignments.create({ data: { event_id: eventId, user_id: userId, role: 'HELPER' } });
      return tx.helper_assignments.create({ data: { event_id: eventId, user_id: userId, store_id: storeId } });
    }, { maxWait: 10_000, timeout: 25_000 }));
  }

  async moveHelper(session: any, eventId: bigint, businessId: bigint, assignmentId: bigint, storeId: bigint) {
    return serialize(await this.prisma.$transaction(async tx => {
      await this.assertBusiness(session, eventId, businessId, tx);
      await this.assertStore(tx, eventId, businessId, storeId);
      const row = await tx.helper_assignments.findFirst({ where: { id: assignmentId, event_id: eventId, status: 'ACTIVA', stores: { business_id: businessId } } });
      if (!row) throw new NotFoundException('Asignación activa no encontrada en tu negocio.');
      await tx.$queryRaw`SELECT id FROM users WHERE id = ${row.user_id} FOR UPDATE`;
      const active = await tx.helper_assignments.findFirst({ where: { id: assignmentId, status: 'ACTIVA' } });
      if (!active) throw new ConflictException('El ayudante ya fue movido o desactivado.');
      if (active.store_id === storeId) return active;
      await tx.helper_assignments.update({ where: { id: assignmentId }, data: { status: 'FINALIZADA', end_date: new Date() } });
      return tx.helper_assignments.create({ data: { event_id: eventId, user_id: row.user_id, store_id: storeId } });
    }, { maxWait: 10_000, timeout: 25_000 }));
  }

  async deactivateHelper(session: any, eventId: bigint, businessId: bigint, assignmentId: bigint) {
    return this.prisma.$transaction(async tx => {
      await this.assertBusiness(session, eventId, businessId, tx);
      const row = await tx.helper_assignments.findFirst({ where: { id: assignmentId, event_id: eventId, status: 'ACTIVA', stores: { business_id: businessId } } });
      if (!row) throw new NotFoundException('Asignación activa no encontrada en tu negocio.');
      await tx.$queryRaw`SELECT id FROM users WHERE id = ${row.user_id} FOR UPDATE`;
      const changed = await tx.helper_assignments.updateMany({ where: { id: assignmentId, status: 'ACTIVA' }, data: { status: 'FINALIZADA', end_date: new Date() } });
      if (!changed.count) throw new ConflictException('El ayudante ya fue desactivado.');
      const other = await tx.helper_assignments.count({ where: { event_id: eventId, user_id: row.user_id, status: 'ACTIVA' } });
      if (!other) await tx.event_assignments.updateMany({ where: { event_id: eventId, user_id: row.user_id, role: 'HELPER', status: 'ACTIVA' }, data: { status: 'FINALIZADA', end_date: new Date() } });
      return { message: 'Ayudante desactivado. El historial de tiendas permanece.' };
    }, { maxWait: 10_000, timeout: 25_000 });
  }
}
