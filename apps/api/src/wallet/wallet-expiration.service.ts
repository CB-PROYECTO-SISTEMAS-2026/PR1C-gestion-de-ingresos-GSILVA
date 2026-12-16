import { Injectable, Logger, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { MailService } from '../mail/mail.service';
import { recordAudit } from '../audit/audit.service';
import { consumeLots, pointsExpiryOf, walletBalance } from './wallet-spending';

const TICK_MS = 5 * 60_000;
const NOTICE_WINDOW_MS = 3 * 86_400_000;

/**
 * Vence el saldo de las billeteras cuando llega `events.points_expire_at`.
 * Cada billetera se procesa en su propia transacción corta: bloquea la fila, registra EXPIRACION por el saldo
 * restante y la marca EXPIRADA. El índice único `uq_wallet_expiration_once` impide expirar dos veces aunque
 * dos instancias de la API corran el proceso a la vez.
 */
@Injectable()
export class WalletExpirationService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(WalletExpirationService.name);
  private timer?: NodeJS.Timeout;
  private first?: NodeJS.Timeout;
  private running = false;
  constructor(private readonly prisma: PrismaService, private readonly mail: MailService) {}

  onModuleInit() {
    if (process.env.DISABLE_BACKGROUND_JOBS === 'true') return;
    this.first = setTimeout(() => void this.tick(), 20_000);
    this.timer = setInterval(() => void this.tick(), TICK_MS);
  }
  onModuleDestroy() { clearInterval(this.timer); clearTimeout(this.first); }

  /** Nunca se solapa consigo mismo ni tumba la API: los errores quedan en el log y se reintenta en el siguiente ciclo. */
  async tick() {
    if (this.running) return;
    this.running = true;
    try { await this.expireDue(); await this.notifyExpiring(); }
    catch (error) { this.logger.warn(`Ciclo de vencimiento con error temporal: ${error instanceof Error ? error.message : 'desconocido'}`); }
    finally { this.running = false; }
  }

  /** Actor de auditoría de los procesos automáticos: la primera cuenta administradora activa. */
  private async systemActor() {
    const admin = await this.prisma.users.findFirst({ where: { global_role: 'ADMIN', status: 'ACTIVE' }, orderBy: { id: 'asc' }, select: { id: true } });
    return admin?.id ?? null;
  }

  async expireDue(onlyEventId?: bigint, now = new Date()) {
    const events = await this.prisma.events.findMany({ where: { points_expire_at: { lte: now }, points_expiration_processed_at: null, ...(onlyEventId ? { id: onlyEventId } : {}) }, select: { id: true, end_at: true, points_expire_at: true } });
    const actor = events.length ? await this.systemActor() : null;
    let expiredWallets = 0, expiredPoints = 0;
    for (const event of events) {
      const wallets = await this.prisma.event_wallets.findMany({ where: { event_id: event.id, status: 'ACTIVA' }, select: { id: true } });
      let failures = 0;
      for (const wallet of wallets) {
        try {
          const amount = await this.expireWallet(event.id, wallet.id, actor);
          if (amount !== null) { expiredWallets++; expiredPoints += Number(amount); }
        } catch (error) { failures++; this.logger.warn(`No se pudo vencer la billetera ${wallet.id}: ${error instanceof Error ? error.message : 'error'}`); }
      }
      if (!failures) await this.prisma.events.updateMany({ where: { id: event.id, points_expiration_processed_at: null }, data: { points_expiration_processed_at: new Date() } });
    }
    return { events: events.length, wallets: expiredWallets, points: expiredPoints.toFixed(2) };
  }

  /** Devuelve el monto vencido, o `null` si la billetera ya estaba vencida (idempotencia). */
  async expireWallet(eventId: bigint, walletId: bigint, actor: bigint | null) {
    return this.prisma.$transaction(async tx => {
      const [wallet] = await tx.$queryRaw<{ id: bigint; user_id: bigint; status: string }[]>`SELECT id, user_id, status FROM event_wallets WHERE id = ${walletId} AND event_id = ${eventId} FOR UPDATE`;
      if (!wallet || wallet.status === 'EXPIRADA') return null;
      const balance = await walletBalance(tx, wallet.id);
      let entryId: bigint | null = null;
      if (balance.gt(0)) {
        const entry = await tx.wallet_transactions.create({ data: { user_id: wallet.user_id, event_id: eventId, wallet_id: wallet.id, type: 'EXPIRACION', amount: balance.negated(), reason: 'Vencimiento automático de puntos del evento' } });
        await consumeLots(tx, wallet.id, entry.id, balance);
        entryId = entry.id;
      }
      await tx.event_wallets.update({ where: { id: wallet.id }, data: { status: 'EXPIRADA', expired_at: new Date(), updated_at: new Date() } });
      if (actor) await recordAudit(tx, { eventId, actorUserId: actor, action: 'PUNTOS_VENCIDOS', entityType: 'EVENT_WALLET', entityId: wallet.id, result: 'SUCCESS', reason: 'Vencimiento automático', metadata: { userId: wallet.user_id.toString(), amount: balance.toFixed(2), transactionId: entryId?.toString() ?? null, automated: true } });
      return balance.toFixed(2);
    });
  }

  /** Aviso único por billetera con saldo cuando faltan 3 días o menos para el vencimiento. */
  async notifyExpiring(now = new Date()) {
    const events = await this.prisma.events.findMany({ where: { points_expire_at: { gt: now, lte: new Date(now.getTime() + NOTICE_WINDOW_MS) } }, select: { id: true, name: true, end_at: true, points_expire_at: true, primary_color: true } });
    for (const event of events) {
      const wallets = await this.prisma.event_wallets.findMany({ where: { event_id: event.id, status: 'ACTIVA', expiry_notice_sent_at: null }, select: { id: true, users: { select: { email: true, first_name: true } } } });
      for (const wallet of wallets) {
        const balance = await walletBalance(this.prisma, wallet.id);
        if (balance.lte(0)) continue;
        // Se marca antes de enviar: dos procesos simultáneos nunca envían dos avisos.
        const claimed = await this.prisma.event_wallets.updateMany({ where: { id: wallet.id, expiry_notice_sent_at: null }, data: { expiry_notice_sent_at: new Date() } });
        if (!claimed.count) continue;
        await this.mail.sendSafely('vencimiento de puntos', () => this.mail.sendPointsExpiring(wallet.users.email, { name: wallet.users.first_name, eventName: event.name, balance: balance.toFixed(2), expiresAt: pointsExpiryOf(event), color: event.primary_color }));
      }
    }
  }
}
