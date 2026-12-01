import { Injectable, Logger, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { MailService } from '../mail/mail.service';

type Candidate = { user_id: bigint; event_id: bigint; email: string; first_name: string; last_name: string; event_name: string; amount: string | number; end_at: Date };

@Injectable()
export class ExpirationNotificationsService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(ExpirationNotificationsService.name);
  private timer?: NodeJS.Timeout;
  private running = false;
  constructor(private readonly prisma: PrismaService, private readonly mail: MailService) {}

  onModuleInit() { void this.run(); this.timer = setInterval(() => void this.run(), 6 * 60 * 60 * 1000); this.timer.unref(); }
  onModuleDestroy() { if (this.timer) clearInterval(this.timer); }

  private async run() {
    if (this.running) return;
    this.running = true;
    try { await this.notifyUpcomingExpirations(new Date()); }
    catch (error) { this.logger.error('No se pudieron generar avisos de vencimiento.', error instanceof Error ? error.stack : undefined); }
    finally { this.running = false; }
  }

  async notifyUpcomingExpirations(now: Date) {
    const from = new Date(now.getTime() - 30 * 86400000);
    const until = new Date(now.getTime() - 23 * 86400000);
    const candidates = await this.prisma.$queryRaw<Candidate[]>`
      SELECT l.user_id, l.origin_event_id AS event_id, u.email, u.first_name, u.last_name,
             e.name AS event_name, SUM(l.remaining_amount) AS amount, e.end_at
      FROM wallet_lots l
      INNER JOIN events e ON e.id = l.origin_event_id
      INNER JOIN users u ON u.id = l.user_id
      WHERE l.remaining_amount > 0 AND e.end_at > ${from} AND e.end_at <= ${until}
      GROUP BY l.user_id, l.origin_event_id, u.email, u.first_name, u.last_name, e.name, e.end_at
      ORDER BY e.end_at ASC
      LIMIT 100
    `;
    let created = 0;
    for (const candidate of candidates) {
      const notification = await this.prisma.$transaction(async (tx) => {
        const lockKey = `wallet-expiry:${candidate.user_id}:${candidate.event_id}`;
        await tx.$queryRaw`SELECT pg_advisory_xact_lock(hashtext(${lockKey}))`;
        const existing = await tx.notifications.findFirst({ where: { user_id: candidate.user_id, event_id: candidate.event_id, type: 'WALLET_EXPIRATION_WARNING' }, select: { id: true } });
        if (existing) return null;
        const amount = Number(candidate.amount).toFixed(2);
        return tx.notifications.create({ data: {
          user_id: candidate.user_id, event_id: candidate.event_id, type: 'WALLET_EXPIRATION_WARNING',
          title: 'Tu saldo vencerá pronto',
          message: `Tienes Bs ${amount} de saldo del evento ${candidate.event_name}. Vencerá el ${new Intl.DateTimeFormat('es-BO', { dateStyle: 'long', timeZone: 'America/La_Paz' }).format(new Date(candidate.end_at.getTime() + 30 * 86400000))}.`,
        } });
      });
      if (!notification) continue;
      created++;
      const amount = Number(candidate.amount).toFixed(2);
      try { await this.mail.sendWalletExpirationWarning(candidate.email, `${candidate.first_name} ${candidate.last_name}`, candidate.event_name, amount, new Date(candidate.end_at.getTime() + 30 * 86400000)); }
      catch (error) { this.logger.error(`Aviso ${notification.id} guardado en la bandeja, pero no se pudo enviar el correo.`, error instanceof Error ? error.stack : undefined); }
    }
    return created;
  }
}
