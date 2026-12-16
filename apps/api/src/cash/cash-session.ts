import { ConflictException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { POINTS_PER_BOB } from '../wallet/wallet-spending';

type Tx = Prisma.TransactionClient;

/**
 * Turno de caja abierto del operador en el evento; se abre solo con la primera operación en efectivo.
 * La fila queda bloqueada hasta el fin de la transacción, por lo que un cierre simultáneo espera
 * y la operación nunca cae en una caja ya declarada.
 */
export async function openCashSession(tx: Tx, eventId: bigint, operatorId: bigint, role: 'RECARGADOR' | 'REFUND_OPERATOR') {
  await tx.$executeRaw`INSERT INTO cash_sessions (event_id, operator_user_id, role) VALUES (${eventId}, ${operatorId}, ${role}) ON CONFLICT (event_id, operator_user_id) WHERE status = 'OPEN' DO NOTHING`;
  const [session] = await tx.$queryRaw<{ id: bigint }[]>`SELECT id FROM cash_sessions WHERE event_id = ${eventId} AND operator_user_id = ${operatorId} AND status = 'OPEN' FOR UPDATE`;
  return session.id;
}

/** Una reversión pertenece a la caja de la operación original; si esa caja ya se cerró, no se puede revertir. */
export async function assertSessionOpen(tx: Tx, sessionId: bigint | null) {
  if (!sessionId) return;
  const [session] = await tx.$queryRaw<{ status: string }[]>`SELECT status FROM cash_sessions WHERE id = ${sessionId} FOR UPDATE`;
  if (session?.status !== 'OPEN') throw new ConflictException('La caja de esta operación ya fue cerrada; la reversión debe gestionarse con administración.');
}

/**
 * Efectivo esperado de un turno en Bs:
 *   + fondo inicial del turno
 *   + recargas cobradas  − reversiones de recargas
 *   − devoluciones entregadas  + reversiones de devoluciones
 *   − liquidaciones pagadas a negocios desde esta caja.
 * Las compras con puntos no mueven efectivo y no participan.
 */
export async function cashSummary(tx: Tx | Prisma.TransactionClient, sessionId: bigint) {
  const rows = await tx.$queryRaw<{ type: string; related_type: string | null; total: Prisma.Decimal | null; count: number }[]>`
    SELECT t.type, r.type AS related_type, SUM(t.amount) AS total, COUNT(*)::int AS count
    FROM wallet_transactions t LEFT JOIN wallet_transactions r ON r.id = t.related_transaction_id
    WHERE t.cash_session_id = ${sessionId} GROUP BY t.type, r.type`;
  const [paid] = await tx.$queryRaw<{ total: Prisma.Decimal | null; count: number }[]>`SELECT SUM(net_payable) AS total, COUNT(*)::int AS count FROM business_settlements WHERE cash_session_id = ${sessionId} AND status = 'PAID'`;
  const [own] = await tx.$queryRaw<{ opening_float: Prisma.Decimal | null }[]>`SELECT opening_float FROM cash_sessions WHERE id = ${sessionId}`;
  const opening = new Prisma.Decimal(own?.opening_float ?? 0);
  const sum = (type: string, related: string | null = null) => rows.filter(row => row.type === type && row.related_type === related).reduce((total, row) => total.plus(row.total ?? 0), new Prisma.Decimal(0));
  const count = (type: string) => rows.filter(row => row.type === type).reduce((n, row) => n + row.count, 0);
  const toBob = (points: Prisma.Decimal) => points.div(POINTS_PER_BOB);
  const recharges = toBob(sum('RECARGA'));
  const rechargeReversals = toBob(sum('REVERSION', 'RECARGA')).negated();
  const refunds = toBob(sum('DEVOLUCION')).negated();
  const refundReversals = toBob(sum('REVERSION', 'DEVOLUCION'));
  const settlements = new Prisma.Decimal(paid?.total ?? 0);
  const received = recharges.minus(rechargeReversals);
  const delivered = refunds.minus(refundReversals).plus(settlements);
  return {
    opening: opening.toFixed(2), received: received.toFixed(2), delivered: delivered.toFixed(2), expected: opening.plus(received).minus(delivered).toFixed(2),
    detail: { recharges: recharges.toFixed(2), rechargeReversals: rechargeReversals.toFixed(2), refunds: refunds.toFixed(2), refundReversals: refundReversals.toFixed(2), settlements: settlements.toFixed(2) },
    counts: { recharges: count('RECARGA'), refunds: count('DEVOLUCION'), reversals: count('REVERSION'), settlements: paid?.count ?? 0 },
  };
}
