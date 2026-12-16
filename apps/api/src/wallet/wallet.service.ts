import { BadRequestException, ConflictException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { createHash } from 'node:crypto';
import { PrismaService } from '../prisma/prisma.service';
import { serialize } from '../common/serialize';
import { assertIdentityComplete } from '../common/identity';
import { recordAudit } from '../audit/audit.service';
import { assertSessionOpen, openCashSession } from '../cash/cash-session';
import { effectiveEventStatus, requireOperation } from '../common/operation-window';
import { AdjustmentDto } from './wallet.dto';
import { assertWalletOpen, consumeLots, defaultPointsExpiry, eventBalance, insufficient, lockWallet, POINTS_PER_BOB, pointsExpiryOf, REVERSAL_WINDOW_MS, walletBalance, walletExpired } from './wallet-spending';

const DEFAULT_MAX_RECHARGE = '10000';
const money = (value: string) => new Prisma.Decimal(value);
const eventBrand = { id: true, name: true, start_at: true, end_at: true, status: true, primary_color: true, accent_color: true, points_expire_at: true, media_assets_events_logo_asset_idTomedia_assets: { select: { url: true } }, media_assets_events_banner_asset_idTomedia_assets: { select: { url: true } } } as const;

@Injectable()
export class WalletService {
  constructor(private readonly prisma: PrismaService) {}

  private amount(value: string, max: string) {
    if (!/^\d{1,5}(\.\d{1,2})?$/.test(value)) throw new BadRequestException('Monto inválido.');
    const amount = money(value);
    if (amount.lte(0) || amount.gt(money(max))) throw new BadRequestException(`El monto debe ser mayor a cero y no superar Bs ${max}.`);
    return amount.mul(POINTS_PER_BOB);
  }

  private actor(session: any) { return BigInt(session.user.id); }
  private assertAdmin(session: any) {
    if (session?.user?.globalRole !== 'ADMIN') throw new ForbiddenException('Solo administración puede ajustar billeteras.');
  }

  /** Recargar: asignación de recargador del evento, dentro de su ventana y con el evento en curso. */
  private async assertRecharger(session: any, eventId: bigint, tx: Prisma.TransactionClient | PrismaService = this.prisma) {
    const { assignmentId } = await requireOperation(tx, { userId: this.actor(session), eventId, roles: ['RECARGADOR'], kind: 'RECHARGE', deniedMessage: 'No tienes una asignación de recargador en este evento.' });
    return assignmentId;
  }

  /** Revertir una recarga propia (30 s): basta la asignación; corregir un error no depende del horario. */
  private async rechargerAssignment(session: any, eventId: bigint, tx: Prisma.TransactionClient | PrismaService = this.prisma) {
    const assignment = await tx.event_assignments.findFirst({ where: { user_id: this.actor(session), event_id: eventId, role: 'RECARGADOR', status: 'ACTIVA' }, select: { id: true } });
    if (!assignment) throw new ForbiddenException('Tu asignación de recargador ya no está activa.');
    return assignment.id;
  }

  /**
   * QR → credencial → entrada → titular → evento. Un QR de otro evento se rechaza antes de revelar datos del titular.
   * Con `lock`, la credencial y la entrada quedan bloqueadas para que una reposición concurrente no se cuele.
   */
  async resolve(tx: Prisma.TransactionClient | PrismaService, eventId: bigint, token: string, lock = false) {
    if (!/^[A-Za-z0-9_-]{40,60}$/.test(token)) throw new BadRequestException('El QR no es válido.');
    const tokenHash = createHash('sha256').update(token).digest('hex');
    const select = {
      id: true, event_id: true, status: true, ticket_id: true, public_code: true,
      tickets: { select: { status: true, event_id: true, beneficiary_user_id: true, orders: { select: { status: true } }, ticket_types: { select: { name: true } }, users: { select: { id: true, first_name: true, last_name: true, status: true, document_number: true, profile_photo_asset_id: true, media_assets_users_profile_photo_asset_idTomedia_assets: { select: { url: true } } } } } },
      events: { select: { id: true, name: true, end_at: true, status: true, points_expire_at: true } },
    } as const;
    let credential = await tx.access_credentials.findUnique({ where: { token_hash: tokenHash }, select });
    if (!credential) throw new NotFoundException('QR no encontrado.');
    if (lock) {
      await tx.$queryRaw`SELECT id FROM access_credentials WHERE id = ${credential.id} FOR UPDATE`;
      if (credential.ticket_id) await tx.$queryRaw`SELECT id FROM tickets WHERE id = ${credential.ticket_id} FOR UPDATE`;
      credential = await tx.access_credentials.findUnique({ where: { token_hash: tokenHash }, select });
      if (!credential) throw new NotFoundException('QR no encontrado.');
    }
    if (credential.event_id !== eventId) throw new ForbiddenException('El QR no pertenece a este evento. Los puntos de cada evento son independientes.');
    const ticket = credential.tickets;
    if (credential.status !== 'ACTIVO' || !ticket || ticket.event_id !== eventId || ticket.status !== 'VALIDA' || ticket.orders.status !== 'APROBADA' || !ticket.users || ticket.users.status !== 'ACTIVE') throw new ConflictException('La credencial o la entrada ya no está activa.');
    // El estado del evento lo decide `requireOperation` según la operación: después del evento aún se devuelve saldo.
    assertIdentityComplete(ticket.users, { subject: 'holder' });
    return { credential, user: ticket.users, ticketType: ticket.ticket_types.name, event: credential.events };
  }

  /** Una tarjeta por evento: saldo propio, vencimiento y estado. Incluye eventos con entrada válida aunque aún no tengan movimientos. */
  async mine(userId: bigint) {
    const [wallets, tickets] = await Promise.all([
      this.prisma.event_wallets.findMany({ where: { user_id: userId }, select: { id: true, status: true, expired_at: true, events: { select: eventBrand } } }),
      this.prisma.tickets.findMany({ where: { beneficiary_user_id: userId, status: 'VALIDA', orders: { status: 'APROBADA' } }, select: { events: { select: eventBrand } }, distinct: ['event_id'] }),
    ]);
    const sums = wallets.length ? await this.prisma.wallet_transactions.groupBy({ by: ['wallet_id'], where: { wallet_id: { in: wallets.map(w => w.id) } }, _sum: { amount: true }, _max: { created_at: true } }) : [];
    const known = new Set(wallets.map(w => w.events.id.toString()));
    const rows = [
      ...wallets.map(wallet => {
        const sum = sums.find(row => row.wallet_id === wallet.id);
        return { walletId: wallet.id, event: wallet.events, balance: (sum?._sum.amount ?? money('0')).toFixed(2), lastMovementAt: sum?._max.created_at ?? null, status: wallet.status, expiredAt: wallet.expired_at };
      }),
      // Eventos con entrada pero sin movimientos todavía (no los cancelados: ahí no se recargará).
      ...tickets.filter(t => !known.has(t.events.id.toString()) && t.events.status !== 'CANCELADO').map(t => ({ walletId: null, event: t.events, balance: '0.00', lastMovementAt: null, status: 'ACTIVA', expiredAt: null })),
    ].map(row => ({ ...row, event: { ...row.event, status: effectiveEventStatus(row.event) }, expiresAt: pointsExpiryOf(row.event), expired: walletExpired(row.event, row) }))
      // Primero lo útil: evento en curso, luego billeteras con saldo, luego por fecha; las vencidas al final.
      .sort((a, b) => Number(a.expired) - Number(b.expired) || Number(b.event.status === 'ACTIVO') - Number(a.event.status === 'ACTIVO') || Number(b.balance) - Number(a.balance) || +new Date(b.event.start_at) - +new Date(a.event.start_at));
    return serialize({ pointsPerBob: POINTS_PER_BOB, currency: 'BOB', wallets: rows });
  }

  async transactions(userId: bigint, eventId?: bigint, cursor?: bigint) {
    const rows = await this.prisma.wallet_transactions.findMany({ where: { user_id: userId, ...(eventId ? { event_id: eventId } : {}), ...(cursor ? { id: { lt: cursor } } : {}) }, select: {
      id: true, type: true, amount: true, status: true, created_at: true, related_transaction_id: true, reason: true,
      events: { select: { id: true, name: true } }, sales: { select: { id: true, stores: { select: { name: true } } } },
    }, orderBy: { id: 'desc' }, take: 30 });
    // El motivo de una compra es una huella interna; al usuario se le muestra la tienda.
    return serialize(rows.map(({ reason, sales, ...row }) => ({ ...row, detail: row.type === 'COMPRA' ? sales[0]?.stores.name ?? null : row.type === 'AJUSTE' || row.type === 'EXPIRACION' ? reason : null })));
  }

  async resolveForRecharge(session: any, eventId: bigint, token: string) {
    await this.assertRecharger(session, eventId);
    const { user, event, ticketType } = await this.resolve(this.prisma, eventId, token);
    return this.prisma.$transaction(async tx => {
      const balance = await eventBalance(tx, user.id, eventId);
      return { name: `${user.first_name} ${user.last_name}`, photoUrl: user.media_assets_users_profile_photo_asset_idTomedia_assets?.url ?? null, event: { id: event.id.toString(), name: event.name }, ticketType, balance: balance.toFixed(2), expiresAt: pointsExpiryOf(event).toISOString(), expired: walletExpired(event) };
    });
  }

  async recharge(session: any, eventId: bigint, token: string, amountInput: string, operationKey: string) {
    const amount = this.amount(amountInput, process.env.RECHARGE_MAX_BOB || DEFAULT_MAX_RECHARGE);
    await this.assertRecharger(session, eventId);
    if (!/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(operationKey)) throw new BadRequestException('Identificador de operación inválido.');
    return this.prisma.$transaction(async tx => {
      const assignmentId = await this.assertRecharger(session, eventId, tx);
      const { credential, user, event } = await this.resolve(tx, eventId, token, true);
      const wallet = await lockWallet(tx, user.id, eventId);
      const existing = await tx.wallet_transactions.findUnique({ where: { operation_key: operationKey } });
      if (existing) {
        if (existing.user_id !== user.id || existing.event_id !== eventId || existing.operator_id !== this.actor(session) || existing.type !== 'RECARGA' || !existing.amount.eq(amount)) throw new ConflictException('Esta clave de operación ya pertenece a otra recarga.');
        return { transactionId: existing.id.toString(), amount: existing.amount.toFixed(2), balance: (await walletBalance(tx, wallet.id)).toFixed(2), createdAt: existing.created_at.toISOString(), name: `${user.first_name} ${user.last_name}`, repeated: true };
      }
      assertWalletOpen(event, wallet);
      const cashSessionId = await openCashSession(tx, eventId, this.actor(session), 'RECARGADOR');
      const entry = await tx.wallet_transactions.create({ data: { user_id: user.id, event_id: eventId, wallet_id: wallet.id, cash_session_id: cashSessionId, type: 'RECARGA', amount, operator_id: this.actor(session), operation_key: operationKey, reason: `Credencial ${credential.public_code ?? credential.id}` } });
      const lot = await tx.wallet_lots.create({ data: { user_id: user.id, origin_event_id: eventId, wallet_id: wallet.id, original_amount: amount, remaining_amount: amount, expires_at: pointsExpiryOf(event) } });
      await tx.transaction_allocations.create({ data: { transaction_id: entry.id, lot_id: lot.id, amount } });
      await recordAudit(tx, { eventId, actorUserId: this.actor(session), actorAssignmentId: assignmentId, action: 'RECARGA', entityType: 'WALLET_TRANSACTION', entityId: entry.id, result: 'SUCCESS', metadata: { walletId: wallet.id.toString(), amount: amount.toFixed(2), cashSessionId: cashSessionId.toString() } });
      return { transactionId: entry.id.toString(), amount: amount.toFixed(2), balance: (await walletBalance(tx, wallet.id)).toFixed(2), createdAt: entry.created_at.toISOString(), name: `${user.first_name} ${user.last_name}`, repeated: false };
    });
  }

  async reverse(session: any, eventId: bigint, transactionId: bigint) {
    await this.rechargerAssignment(session, eventId);
    return this.prisma.$transaction(async tx => {
      const assignmentId = await this.rechargerAssignment(session, eventId, tx);
      const original = await tx.wallet_transactions.findFirst({ where: { id: transactionId, event_id: eventId, operator_id: this.actor(session), type: 'RECARGA', status: 'CONFIRMADA' } });
      if (!original) throw new NotFoundException('Recarga no encontrada en tu operación de este evento.');
      const wallet = await lockWallet(tx, original.user_id, eventId);
      const prior = await tx.wallet_transactions.findFirst({ where: { type: 'REVERSION', related_transaction_id: original.id } });
      if (prior) return { transactionId: prior.id.toString(), amount: prior.amount.toFixed(2), balance: (await walletBalance(tx, wallet.id)).toFixed(2), repeated: true };
      if (Date.now() - original.created_at.getTime() > REVERSAL_WINDOW_MS) throw new ConflictException('El plazo de reversión de 30 segundos terminó.');
      const balance = await walletBalance(tx, wallet.id);
      if (balance.lt(original.amount)) throw new ConflictException('El saldo disponible ya no alcanza para revertir esta recarga.');
      await assertSessionOpen(tx, original.cash_session_id);
      const inverse = await tx.wallet_transactions.create({ data: { user_id: original.user_id, event_id: eventId, wallet_id: wallet.id, cash_session_id: original.cash_session_id, type: 'REVERSION', amount: original.amount.negated(), operator_id: this.actor(session), related_transaction_id: original.id, reason: 'Reversión dentro de 30 segundos' } });
      // Primero el lote de la propia recarga; si ya se gastó parcialmente, el resto sale de otros lotes de la misma billetera.
      const allocation = await tx.transaction_allocations.findFirst({ where: { transaction_id: original.id, amount: { gt: 0 } } });
      const own = allocation ? await tx.wallet_lots.updateMany({ where: { id: allocation.lot_id, remaining_amount: { gte: original.amount } }, data: { remaining_amount: { decrement: original.amount } } }) : { count: 0 };
      if (own.count === 1) await tx.transaction_allocations.create({ data: { transaction_id: inverse.id, lot_id: allocation!.lot_id, amount: original.amount.negated() } });
      else await consumeLots(tx, wallet.id, inverse.id, original.amount);
      await recordAudit(tx, { eventId, actorUserId: this.actor(session), actorAssignmentId: assignmentId, action: 'RECARGA_REVERTIDA', entityType: 'WALLET_TRANSACTION', entityId: inverse.id, result: 'SUCCESS', metadata: { originalId: original.id.toString(), amount: original.amount.toFixed(2) } });
      return { transactionId: inverse.id.toString(), amount: inverse.amount.toFixed(2), balance: (await walletBalance(tx, wallet.id)).toFixed(2), repeated: false };
    });
  }

  async searchUsers(session: any, eventId: bigint, query: string) {
    this.assertAdmin(session);
    if (!await this.prisma.events.findUnique({ where: { id: eventId }, select: { id: true } })) throw new NotFoundException('Evento no encontrado.');
    const q = query?.trim();
    if (!q || q.length < 2) throw new BadRequestException('Escribe al menos 2 caracteres.');
    return serialize(await this.prisma.users.findMany({ where: { status: 'ACTIVE', OR: [
      { first_name: { contains: q, mode: 'insensitive' } }, { last_name: { contains: q, mode: 'insensitive' } }, { email: { contains: q, mode: 'insensitive' } }, { document_number: { contains: q, mode: 'insensitive' } },
    ] }, select: { id: true, first_name: true, last_name: true, email: true }, take: 20, orderBy: { first_name: 'asc' } }));
  }

  async adminUser(session: any, eventId: bigint, userId: bigint) {
    this.assertAdmin(session);
    const [event, user] = await Promise.all([
      this.prisma.events.findUnique({ where: { id: eventId }, select: { id: true, name: true, end_at: true, points_expire_at: true } }),
      this.prisma.users.findUnique({ where: { id: userId }, select: { id: true, first_name: true, last_name: true, status: true } }),
    ]);
    if (!event || !user) throw new NotFoundException('Evento o usuario no encontrado.');
    const wallet = await this.prisma.event_wallets.findUnique({ where: { user_id_event_id: { user_id: userId, event_id: eventId } }, select: { id: true, status: true } });
    return { user: serialize(user), event: serialize({ id: event.id, name: event.name }), balance: (await walletBalance(this.prisma, wallet?.id)).toFixed(2), expiresAt: pointsExpiryOf(event).toISOString(), expired: walletExpired(event, wallet), transactions: await this.transactions(userId, eventId) };
  }

  /** Ajuste administrativo dentro de la billetera del evento; puede citar el caso de soporte que lo origina. */
  async adjust(session: any, eventId: bigint, userId: bigint, dto: AdjustmentDto) {
    this.assertAdmin(session);
    const amount = this.amount(dto.amount, process.env.ADJUSTMENT_MAX_BOB || DEFAULT_MAX_RECHARGE);
    const reason = dto.reason?.trim();
    if (!reason || reason.length < 10) throw new BadRequestException('Indica un motivo de al menos 10 caracteres.');
    const supportTicket = dto.supportCode ? await this.prisma.support_tickets.findUnique({ where: { code: dto.supportCode.trim().toUpperCase() }, select: { id: true, user_id: true } }) : null;
    if (dto.supportCode && !supportTicket) throw new BadRequestException('El código de soporte no existe.');
    if (supportTicket && supportTicket.user_id !== userId) throw new BadRequestException('El caso de soporte pertenece a otra cuenta.');
    return this.prisma.$transaction(async tx => {
      const event = await tx.events.findUnique({ where: { id: eventId }, select: { id: true, end_at: true, points_expire_at: true } });
      if (!event) throw new NotFoundException('Evento no encontrado.');
      const user = await tx.users.findUnique({ where: { id: userId }, select: { status: true } });
      if (user?.status !== 'ACTIVE') throw new NotFoundException('Usuario activo no encontrado.');
      const wallet = await lockWallet(tx, userId, eventId);
      assertWalletOpen(event, wallet);
      const signed = dto.direction === 'SUBTRACT' ? amount.negated() : amount;
      const balance = await walletBalance(tx, wallet.id);
      if (signed.lt(0) && balance.lt(amount)) throw insufficient(balance, amount, 'Ajuste');
      const entry = await tx.wallet_transactions.create({ data: { user_id: userId, event_id: eventId, wallet_id: wallet.id, type: 'AJUSTE', amount: signed, operator_id: this.actor(session), reason, support_ticket_id: supportTicket?.id ?? null } });
      if (signed.gt(0)) {
        const lot = await tx.wallet_lots.create({ data: { user_id: userId, origin_event_id: eventId, wallet_id: wallet.id, original_amount: amount, remaining_amount: amount, expires_at: event.points_expire_at ?? defaultPointsExpiry(event.end_at) } });
        await tx.transaction_allocations.create({ data: { transaction_id: entry.id, lot_id: lot.id, amount } });
      } else await consumeLots(tx, wallet.id, entry.id, amount);
      await recordAudit(tx, { eventId, actorUserId: this.actor(session), action: 'WALLET_ADJUSTMENT', entityType: 'WALLET_TRANSACTION', entityId: entry.id, result: 'SUCCESS', reason, metadata: { userId: userId.toString(), walletId: wallet.id.toString(), amount: signed.toFixed(2), supportCode: dto.supportCode ?? null } });
      return { transactionId: entry.id.toString(), balance: (await walletBalance(tx, wallet.id)).toFixed(2) };
    });
  }
}
