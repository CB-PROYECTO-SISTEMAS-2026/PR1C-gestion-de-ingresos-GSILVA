import { Injectable, Logger, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';

type DueLot = { id: bigint; user_id: bigint; origin_event_id: bigint; remaining_amount: string | number; end_at: Date };

@Injectable()
export class WalletExpirationService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(WalletExpirationService.name);
  private timer?: NodeJS.Timeout;
  private running = false;

  constructor(private readonly prisma: PrismaService) {}

  onModuleInit() {
    void this.runScheduledExpiration();
    this.timer = setInterval(() => void this.runScheduledExpiration(), 60_000);
    this.timer.unref();
  }

  onModuleDestroy() { if (this.timer) clearInterval(this.timer); }

  private async runScheduledExpiration() {
    if (this.running) return;
    this.running = true;
    try {
      const expired = await this.expireDueLots(new Date());
      if (expired > 0) this.logger.log(`Se vencieron ${expired} lotes de billetera.`);
    } catch (error) {
      this.logger.error('No se pudieron procesar los vencimientos de billetera.', error instanceof Error ? error.stack : undefined);
    } finally {
      this.running = false;
    }
  }

  async expireDueLots(now: Date): Promise<number> {
    const cutoff = new Date(now.getTime() - 30 * 24 * 60 * 60 * 1000);
    return this.prisma.$transaction(async (tx) => {
      const lots = await tx.$queryRaw<DueLot[]>`
        SELECT l.id, l.user_id, l.origin_event_id, l.remaining_amount, e.end_at
        FROM wallet_lots l
        INNER JOIN events e ON e.id = l.origin_event_id
        WHERE l.remaining_amount > 0 AND e.end_at <= ${cutoff}
        ORDER BY l.id
        LIMIT 100
        FOR UPDATE OF l SKIP LOCKED
      `;
      for (const lot of lots) {
        const cents = Math.round(Number(lot.remaining_amount) * 100);
        if (cents <= 0) continue;
        const expiresAt = new Date(lot.end_at.getTime() + 30 * 24 * 60 * 60 * 1000);
        const amount = (cents / 100).toFixed(2);
        await tx.wallet_lots.update({ where: { id: lot.id }, data: { remaining_amount: '0.00', expires_at: expiresAt } });
        const transaction = await tx.wallet_transactions.create({ data: {
          user_id: lot.user_id, event_id: lot.origin_event_id, type: 'EXPIRACION', amount: (-cents / 100).toFixed(2),
          reason: 'Vencimiento de saldo 30 días después del evento de origen', status: 'CONFIRMADA',
        } });
        await tx.transaction_allocations.create({ data: { transaction_id: transaction.id, lot_id: lot.id, amount } });
      }
      return lots.length;
    }, { timeout: 30000 });
  }
}
