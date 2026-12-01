import { BadRequestException, ConflictException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { serialize } from '../common/serialize';

@Injectable()
export class WalletReversalService {
  constructor(private readonly prisma: PrismaService) {}

  private async assertRecharger(userId: bigint, eventId: bigint) {
    const now = new Date();
    const assignment = await this.prisma.event_assignments.findFirst({ where: { user_id: userId, event_id: eventId, role: 'RECARGADOR', status: 'ACTIVA', start_date: { lte: now }, OR: [{ end_date: null }, { end_date: { gt: now } }] }, select: { id: true } });
    if (!assignment) throw new ForbiddenException('Necesitas una asignación activa de Recargador para este evento.');
  }

  async recent(session: any, eventId: bigint) {
    const operatorId = BigInt(session?.user?.id ?? 0);
    if (!operatorId) throw new ForbiddenException('Inicia sesión para continuar.');
    await this.assertRecharger(operatorId, eventId);
    const now = Date.now();
    const transactions = await this.prisma.wallet_transactions.findMany({ where: { event_id: eventId, operator_id: operatorId, type: 'RECARGA' }, select: { id: true, user_id: true, amount: true, status: true, reason: true, created_at: true, users_wallet_transactions_user_idTousers: { select: { first_name: true, last_name: true } }, other_wallet_transactions: { where: { type: 'REVERSION' }, select: { id: true }, take: 1 } }, orderBy: [{ created_at: 'desc' }, { id: 'desc' }], take: 50 });
    return serialize(transactions.map((transaction) => ({ id: transaction.id, user: transaction.users_wallet_transactions_user_idTousers, amount: transaction.amount, status: transaction.status, createdAt: transaction.created_at, reversible: transaction.status === 'CONFIRMADA' && transaction.other_wallet_transactions.length === 0 && now - transaction.created_at.getTime() <= 30_000 })));
  }

  async reverse(session: any, eventId: bigint, transactionId: bigint) {
    const operatorId = BigInt(session?.user?.id ?? 0);
    if (!operatorId) throw new ForbiddenException('Inicia sesión para continuar.');
    await this.assertRecharger(operatorId, eventId);
    return serialize(await this.prisma.$transaction(async (tx) => {
      const original = await tx.wallet_transactions.findFirst({ where: { id: transactionId, event_id: eventId, operator_id: operatorId, type: 'RECARGA' }, select: { id: true, user_id: true, amount: true, status: true, created_at: true, transaction_allocations: { select: { amount: true, lot_id: true, wallet_lots: { select: { id: true, remaining_amount: true } } } } } });
      if (!original) throw new NotFoundException('No se encontró la recarga de este evento y recargador.');
      if (original.status !== 'CONFIRMADA') throw new ConflictException('La recarga ya fue modificada o revertida.');
      if (Date.now() - original.created_at.getTime() > 30_000 || original.created_at.getTime() > Date.now()) throw new ConflictException('La ventana de reversión de 30 segundos expiró.');
      await tx.$queryRaw`SELECT id FROM users WHERE id = ${original.user_id} FOR UPDATE`;
      const reversed = await tx.wallet_transactions.findFirst({ where: { related_transaction_id: original.id, type: 'REVERSION' }, select: { id: true } });
      if (reversed) throw new ConflictException('La recarga ya fue revertida.');
      const amount = Number(original.amount);
      if (original.transaction_allocations.length !== 1 || Number(original.transaction_allocations[0].wallet_lots.remaining_amount) !== amount) throw new ConflictException('No se puede revertir: el saldo de esta recarga ya fue utilizado.');
      const allocation = original.transaction_allocations[0];
      const reversal = await tx.wallet_transactions.create({ data: { user_id: original.user_id, event_id: eventId, type: 'REVERSION', amount: (-amount).toFixed(2), operator_id: operatorId, related_transaction_id: original.id, reason: 'Reversión de recarga dentro de 30 segundos', status: 'CONFIRMADA' } });
      await tx.wallet_lots.update({ where: { id: allocation.lot_id }, data: { remaining_amount: '0.00' } });
      await tx.transaction_allocations.create({ data: { transaction_id: reversal.id, lot_id: allocation.lot_id, amount: (-amount).toFixed(2) } });
      await tx.wallet_transactions.update({ where: { id: original.id }, data: { status: 'REVERTIDA' } });
      return { originalTransactionId: original.id, reversalTransactionId: reversal.id, status: 'REVERTIDA' };
    }, { timeout: 30000 }));
  }
}
