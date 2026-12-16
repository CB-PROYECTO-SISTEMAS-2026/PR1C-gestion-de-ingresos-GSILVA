import { PrismaClient } from '@prisma/client';
import { randomUUID } from 'node:crypto';
import { buildWorld, disposable, testUrl, type World } from './helpers/s3-world';

/** Ventas con puntos, stock por tienda y devoluciones sobre PostgreSQL real (transacciones y bloqueos reales). */
const integration = disposable ? describe : describe.skip;

integration('Sprint 3: ventas, inventario y devoluciones transaccionales', () => {
  const prisma = new PrismaClient({ datasources: { db: { url: testUrl || 'postgresql://omitida@localhost:1/omitida' } } });
  let w: World;
  const funded = async (label: string, amount = '100') => {
    const a = await w.attendeeWithTicket(label);
    await w.wallet.recharge(w.recharger.session, w.eventId, a.token, amount, randomUUID());
    return a;
  };
  const sell = (token: string, quantity: number, key = randomUUID(), productId = w.productId) => w.commerce.sale(w.helper.session, w.eventId, w.storeId, { token, lines: [{ productId: productId.toString(), quantity }], operationKey: key });
  const stock = async (productId = w.productId) => (await prisma.store_inventory.findFirstOrThrow({ where: { event_id: w.eventId, store_id: w.storeId, product_id: productId } })).stock_quantity;
  const restock = (quantity: number, productId = w.productId) => w.business.moveStock(w.owner.session, w.eventId, w.businessId, w.storeId, productId, { type: 'RESTOCK', quantity });

  beforeAll(async () => { w = await buildWorld(prisma); });
  afterAll(async () => { await prisma.$disconnect(); });

  it('recalcula precio en servidor y registra venta, partidas, COMPRA, lote y descuento de stock en una transacción', async () => {
    const a = await funded('venta');
    await restock(10);
    const before = await stock();
    const result = await sell(a.token, 2);
    expect(result).toMatchObject({ total: '30.00', balance: '70.00', repeated: false });
    const sale = await prisma.sales.findUniqueOrThrow({ where: { id: BigInt(result.saleId) }, include: { sale_items: true, wallet_transactions: true } });
    expect(sale.sale_items[0].unit_price_snapshot.toFixed(2)).toBe('15.00');
    expect(sale.wallet_transactions!.type).toBe('COMPRA');
    expect(sale.wallet_transactions!.wallet_id).not.toBeNull();
    expect(await stock()).toBe(before - 2);
    expect(await prisma.inventory_movements.count({ where: { sale_id: sale.id, type: 'SALE', quantity_delta: -2 } })).toBe(1);
  });

  it('rechaza saldo insuficiente sin crear venta ni descontar puntos ni stock', async () => {
    const a = await funded('pobre', '10');
    const before = await stock();
    await expect(sell(a.token, 1)).rejects.toThrow('Saldo insuficiente');
    expect(await prisma.sales.count({ where: { buyer_user_id: a.user.id } })).toBe(0);
    expect(await stock()).toBe(before);
    expect((await w.wallet.mine(a.user.id) as any).wallets[0].balance).toBe('10.00');
  });

  it('stock 2 y carrito 3: RECHAZADO sin descontar puntos ni crear venta', async () => {
    const a = await funded('stock');
    await w.business.moveStock(w.owner.session, w.eventId, w.businessId, w.storeId, w.productId, { type: 'CORRECTION', quantity: 2, reason: 'Conteo físico' });
    await expect(sell(a.token, 3)).rejects.toThrow('Stock insuficiente');
    expect((await w.wallet.mine(a.user.id) as any).wallets[0].balance).toBe('100.00');
    expect(await stock()).toBe(2);
  });

  it('dos ventas simultáneas del último producto: una se registra y la otra se rechaza', async () => {
    const [a, b] = [await funded('ultimo-a'), await funded('ultimo-b')];
    await w.business.moveStock(w.owner.session, w.eventId, w.businessId, w.storeId, w.productId, { type: 'CORRECTION', quantity: 1, reason: 'Conteo físico' });
    const results = await Promise.allSettled([sell(a.token, 1), sell(b.token, 1)]);
    expect(results.filter(r => r.status === 'fulfilled')).toHaveLength(1);
    expect(await stock()).toBe(0);
    const inventory: any = await w.business.inventory(w.owner.session, w.eventId, w.businessId);
    expect(inventory.items.find((i: any) => i.productId === w.productId.toString()).status).toBe('AGOTADO');
    await expect(sell(a.token, 1)).rejects.toThrow('agotado');
  });

  it('dos cobros simultáneos de 90 con saldo 100 dejan uno exitoso; el doble submit no duplica', async () => {
    await restock(50);
    const a = await funded('doble');
    const results = await Promise.allSettled([sell(a.token, 6), sell(a.token, 6)]);
    expect(results.filter(r => r.status === 'fulfilled')).toHaveLength(1);
    const key = randomUUID();
    const b = await funded('submit');
    const [x, y] = await Promise.all([sell(b.token, 1, key), sell(b.token, 1, key)]);
    expect([x.repeated, y.repeated].sort()).toEqual([false, true]);
    expect(await prisma.sales.count({ where: { buyer_user_id: b.user.id } })).toBe(1);
  });

  it('stock bajo se marca STOCK_BAJO y el negocio ve el historial de movimientos', async () => {
    await w.business.moveStock(w.owner.session, w.eventId, w.businessId, w.storeId, w.productId, { type: 'CORRECTION', quantity: 1, reason: 'Conteo físico' });
    const inventory: any = await w.business.inventory(w.owner.session, w.eventId, w.businessId);
    const row = inventory.items.find((i: any) => i.productId === w.productId.toString());
    expect(row.status).toBe('STOCK_BAJO');
    expect(inventory.alerts.low).toBeGreaterThan(0);
    const history: any[] = await w.business.stockMovements(w.owner.session, w.eventId, w.businessId, BigInt(row.inventoryId));
    expect(history.map(m => m.type)).toEqual(expect.arrayContaining(['INITIAL', 'RESTOCK', 'CORRECTION', 'SALE']));
    await expect(w.business.moveStock(w.owner.session, w.eventId, w.businessId, w.storeId, w.productId, { type: 'ADJUSTMENT', quantity: -5, reason: 'Merma' })).rejects.toThrow('negativo');
    await expect(w.business.moveStock(w.helper.session, w.eventId, w.businessId, w.storeId, w.productId, { type: 'RESTOCK', quantity: 5 })).rejects.toThrow();
  });

  it('exige ayudante asignado a la tienda y QR del mismo evento', async () => {
    const a = await funded('permisos');
    await expect(w.commerce.sale(w.recharger.session, w.eventId, w.storeId, { token: a.token, lines: [{ productId: w.productId.toString(), quantity: 1 }], operationKey: randomUUID() })).rejects.toThrow('asignación activa');
    const other = await buildWorld(prisma);
    await expect(other.commerce.sale(other.helper.session, other.eventId, other.storeId, { token: a.token, lines: [{ productId: other.productId.toString(), quantity: 1 }], operationKey: randomUUID() })).rejects.toThrow('no pertenece');
  });

  it('devolución presencial descuenta la billetera del evento y su reversión la restaura exactamente', async () => {
    const a = await funded('devolucion');
    const saved = await w.commerce.refund(w.refunder.session, w.eventId, { token: a.token, amount: '40', operationKey: randomUUID() });
    expect(saved.balance).toBe('60.00');
    const reversed = await w.commerce.reverseRefund(w.refunder.session, w.eventId, BigInt(saved.transactionId));
    expect(reversed.balance).toBe('100.00');
    expect((await w.commerce.reverseRefund(w.refunder.session, w.eventId, BigInt(saved.transactionId))).repeated).toBe(true);
    await expect(w.commerce.refund(w.refunder.session, w.eventId, { token: a.token, amount: '120', operationKey: randomUUID() })).rejects.toThrow('Saldo insuficiente');
    const late = await w.commerce.refund(w.refunder.session, w.eventId, { token: a.token, amount: '20', operationKey: randomUUID() });
    await prisma.wallet_transactions.update({ where: { id: BigInt(late.transactionId) }, data: { created_at: new Date(Date.now() - 31_000) } });
    await expect(w.commerce.reverseRefund(w.refunder.session, w.eventId, BigInt(late.transactionId))).rejects.toThrow('plazo');
  });

  it('el titular sin CI no puede operar: se pide completar el perfil', async () => {
    const a = await funded('sin-ci');
    await prisma.users.update({ where: { id: a.user.id }, data: { document_number: null } });
    await expect(w.wallet.recharge(w.recharger.session, w.eventId, a.token, '10', randomUUID())).rejects.toThrow('CI');
    await expect(sell(a.token, 1)).rejects.toThrow('CI');
  });
});
