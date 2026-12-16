import { ConflictException } from '@nestjs/common';
import { Prisma } from '@prisma/client';

/**
 * Billetera por evento (Sprint 3). Reglas:
 * - Cada (usuario, evento) tiene una fila `event_wallets`; su saldo es la suma de `wallet_transactions.wallet_id`.
 * - Toda mutación bloquea primero esa fila (`FOR UPDATE`), así dos recargas/compras simultáneas se serializan.
 * - Los puntos de un evento nunca se usan en otro: no existe consulta que mezcle billeteras.
 * - Los lotes (`wallet_lots`) se conservan como trazabilidad del origen de los puntos dentro de la misma billetera.
 */
export const REVERSAL_WINDOW_MS = 30_000;
export const POINTS_PER_BOB = 1;
export const DEFAULT_POINTS_EXPIRY_DAYS = 30;
type Tx = Prisma.TransactionClient;
type Db = Tx | { wallet_transactions: Tx['wallet_transactions'] };
const zero = () => new Prisma.Decimal(0);

export type WalletRow = { id: bigint; status: string };
export type ExpiringEvent = { end_at: Date; points_expire_at: Date | null };

export const defaultPointsExpiry = (endAt: Date) => new Date(endAt.getTime() + DEFAULT_POINTS_EXPIRY_DAYS * 86_400_000);
export const pointsExpiryOf = (event: ExpiringEvent) => event.points_expire_at ?? defaultPointsExpiry(event.end_at);
const longDate = (value: Date) => new Intl.DateTimeFormat('es-BO', { dateStyle: 'long', timeZone: 'America/La_Paz' }).format(value);

/** Crea la billetera si no existe y la bloquea hasta el fin de la transacción. */
export async function lockWallet(tx: Tx, userId: bigint, eventId: bigint): Promise<WalletRow> {
  await tx.$executeRaw`INSERT INTO event_wallets (user_id, event_id) VALUES (${userId}, ${eventId}) ON CONFLICT (user_id, event_id) DO NOTHING`;
  const [wallet] = await tx.$queryRaw<WalletRow[]>`SELECT id, status FROM event_wallets WHERE user_id = ${userId} AND event_id = ${eventId} FOR UPDATE`;
  return wallet;
}

export async function walletBalance(db: Db, walletId: bigint | null | undefined) {
  if (!walletId) return zero();
  return (await db.wallet_transactions.aggregate({ where: { wallet_id: walletId }, _sum: { amount: true } }))._sum.amount ?? zero();
}

/** Saldo de un usuario en un evento sin bloquear (lecturas y vistas previas). */
export async function eventBalance(db: Tx, userId: bigint, eventId: bigint) {
  const wallet = await db.event_wallets.findUnique({ where: { user_id_event_id: { user_id: userId, event_id: eventId } }, select: { id: true } });
  return walletBalance(db, wallet?.id);
}

export function walletExpired(event: ExpiringEvent, wallet?: { status: string } | null, now = new Date()) {
  return wallet?.status === 'EXPIRADA' || now >= pointsExpiryOf(event);
}

/** Después del vencimiento el saldo es 0: no se recarga, no se compra y no se devuelve. */
export function assertWalletOpen(event: ExpiringEvent, wallet?: { status: string } | null, now = new Date()) {
  if (walletExpired(event, wallet, now)) throw new ConflictException({ statusCode: 409, code: 'PUNTOS_VENCIDOS', message: `Los puntos de este evento vencieron el ${longDate(pointsExpiryOf(event))}. La billetera ya no admite operaciones.` });
}

/** Descuenta de los lotes de la MISMA billetera para conservar la trazabilidad. El saldo autorizado ya se validó con el ledger. */
export async function consumeLots(tx: Tx, walletId: bigint, transactionId: bigint, amount: Prisma.Decimal) {
  let remaining = amount;
  const lots = await tx.wallet_lots.findMany({ where: { wallet_id: walletId, remaining_amount: { gt: 0 } }, orderBy: [{ expires_at: 'asc' }, { id: 'asc' }] });
  for (const lot of lots) {
    if (remaining.lte(0)) break;
    const taken = Prisma.Decimal.min(remaining, lot.remaining_amount);
    const updated = await tx.wallet_lots.updateMany({ where: { id: lot.id, remaining_amount: { gte: taken } }, data: { remaining_amount: { decrement: taken } } });
    if (updated.count !== 1) throw new ConflictException('El saldo cambió. Intenta nuevamente.');
    await tx.transaction_allocations.create({ data: { transaction_id: transactionId, lot_id: lot.id, amount: taken.negated() } });
    remaining = remaining.sub(taken);
  }
}

/** Devuelve a sus lotes lo que consumió una operación revertida. */
export async function restoreLots(tx: Tx, originalId: bigint, reversalId: bigint) {
  const allocations = await tx.transaction_allocations.findMany({ where: { transaction_id: originalId }, orderBy: { id: 'asc' } });
  for (const allocation of allocations) {
    if (allocation.amount.gte(0)) continue;
    const restored = allocation.amount.negated();
    await tx.wallet_lots.update({ where: { id: allocation.lot_id }, data: { remaining_amount: { increment: restored } } });
    await tx.transaction_allocations.create({ data: { transaction_id: reversalId, lot_id: allocation.lot_id, amount: restored } });
  }
}

export const insufficient = (balance: Prisma.Decimal, amount: Prisma.Decimal, label: string) =>
  new ConflictException({ statusCode: 409, code: 'SALDO_INSUFICIENTE', message: `Saldo insuficiente en la billetera de este evento. Disponible: ${balance.toFixed(2)} pts. ${label}: ${amount.toFixed(2)} pts.` });
