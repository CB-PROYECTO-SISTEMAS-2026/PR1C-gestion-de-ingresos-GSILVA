import { ConflictException } from '@nestjs/common';
import { Prisma } from '@prisma/client';

type Tx = Prisma.TransactionClient;
export type StockStatus = 'SIN_CONTROL' | 'DISPONIBLE' | 'STOCK_BAJO' | 'AGOTADO';

/** Estado visible de un producto en una tienda. `null` = el negocio aún no controla stock para esa combinación. */
export function stockStatus(row?: { stock_quantity: number; low_stock_threshold: number; is_active: boolean } | null): StockStatus {
  if (!row || !row.is_active) return 'SIN_CONTROL';
  if (row.stock_quantity <= 0) return 'AGOTADO';
  return row.stock_quantity <= row.low_stock_threshold ? 'STOCK_BAJO' : 'DISPONIBLE';
}

/**
 * Descuenta stock dentro de la transacción de la venta. Cada UPDATE es condicional (`stock >= cantidad`) y
 * bloquea la fila, así dos ventas simultáneas del último producto nunca dejan stock negativo.
 * Si una línea no alcanza, se lanza el error y la transacción completa (puntos, venta, ledger) se revierte.
 */
export async function takeStockForSale(tx: Tx, input: { eventId: bigint; storeId: bigint; saleId: bigint; actorId: bigint; items: { productId: bigint; name: string; quantity: number }[] }) {
  for (const item of input.items) {
    const row = await tx.store_inventory.findUnique({ where: { event_id_store_id_product_id: { event_id: input.eventId, store_id: input.storeId, product_id: item.productId } }, select: { id: true, is_active: true, stock_quantity: true } });
    if (!row?.is_active) continue;
    const [updated] = await tx.$queryRaw<{ stock_quantity: number }[]>`UPDATE store_inventory SET stock_quantity = stock_quantity - ${item.quantity}, updated_at = now() WHERE id = ${row.id} AND stock_quantity >= ${item.quantity} RETURNING stock_quantity`;
    if (!updated) {
      const [current] = await tx.$queryRaw<{ stock_quantity: number }[]>`SELECT stock_quantity FROM store_inventory WHERE id = ${row.id}`;
      throw new ConflictException({ statusCode: 409, code: 'STOCK_INSUFICIENTE', message: current?.stock_quantity ? `Stock insuficiente de ${item.name}: quedan ${current.stock_quantity}.` : `${item.name} está agotado en esta tienda.` });
    }
    await tx.inventory_movements.create({ data: { inventory_id: row.id, type: 'SALE', quantity_delta: -item.quantity, quantity_after: updated.stock_quantity, actor_user_id: input.actorId, sale_id: input.saleId } });
  }
}

/** Disponibilidad sin bloquear (vista previa del carrito). Devuelve el primer problema o `null`. */
export async function stockProblem(tx: Tx | Prisma.TransactionClient, eventId: bigint, storeId: bigint, items: { productId: bigint; name: string; quantity: number }[]) {
  const rows = await tx.store_inventory.findMany({ where: { event_id: eventId, store_id: storeId, product_id: { in: items.map(i => i.productId) }, is_active: true }, select: { product_id: true, stock_quantity: true } });
  for (const item of items) {
    const row = rows.find(r => r.product_id === item.productId);
    if (row && row.stock_quantity < item.quantity) return row.stock_quantity ? `Stock insuficiente de ${item.name}: quedan ${row.stock_quantity}.` : `${item.name} está agotado en esta tienda.`;
  }
  return null;
}
