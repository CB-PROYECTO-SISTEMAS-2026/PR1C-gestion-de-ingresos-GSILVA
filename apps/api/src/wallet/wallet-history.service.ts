import { ForbiddenException, Injectable } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { serialize } from '../common/serialize';

@Injectable()
export class WalletHistoryService {
  constructor(private readonly prisma: PrismaService) {}

  async mine(session: any) {
    const rawId = session?.user?.id;
    if (!rawId) throw new ForbiddenException('Inicia sesión para consultar tu billetera.');
    const userId = BigInt(rawId);
    const now = new Date();
    const [lots, transactions] = await Promise.all([
      this.prisma.wallet_lots.findMany({ where: { user_id: userId }, select: { remaining_amount: true, expires_at: true } }),
      this.prisma.wallet_transactions.findMany({
        where: { user_id: userId },
        select: {
          id: true, type: true, amount: true, status: true, reason: true, created_at: true,
          events: { select: { id: true, name: true } },
          transaction_allocations: { select: { amount: true, wallet_lots: { select: { origin_event_id: true, events: { select: { id: true, name: true } } } } } },
        },
        orderBy: [{ created_at: 'desc' }, { id: 'desc' }],
      }),
    ]);
    const availableBalance = lots.reduce((sum, lot) => sum + (lot.expires_at && lot.expires_at <= now ? 0 : Number(lot.remaining_amount)), 0);
    const history = transactions.map((transaction) => {
      const origins = transaction.transaction_allocations.map((allocation) => allocation.wallet_lots.events).filter((event) => event !== null);
      return {
        id: transaction.id, type: transaction.type, amount: transaction.amount, status: transaction.status,
        reason: transaction.reason, createdAt: transaction.created_at, event: transaction.events,
        origins: [...new Map(origins.map((event) => [event.id.toString(), event])).values()],
      };
    });
    return serialize({ availableBalance: availableBalance.toFixed(2), history });
  }
}
