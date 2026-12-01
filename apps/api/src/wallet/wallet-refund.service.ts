import { createHash } from 'node:crypto';
import { BadRequestException, ConflictException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { serialize } from '../common/serialize';
import { recordAudit } from '../common/audit-log';

@Injectable()
export class WalletRefundService {
  constructor(private readonly prisma: PrismaService) {}

  private async refundContext(session: any) {
    const assignment = session.currentAssignment;
    if (!assignment || assignment.role !== 'REFUND_OPERATOR' || !assignment.events?.id) throw new ForbiddenException('Selecciona una asignación activa de Devoluciones.');
    const now = new Date();
    const active = await this.prisma.event_assignments.findFirst({ where: {
      id: BigInt(assignment.id), event_id: BigInt(assignment.events.id), user_id: BigInt(session.user.id),
      role: 'REFUND_OPERATOR', status: 'ACTIVA', start_date: { lte: now }, OR: [{ end_date: null }, { end_date: { gt: now } }],
    }, select: { id: true, event_id: true } });
    if (!active) throw new ForbiddenException('Tu asignación de Devoluciones no está activa.');
    return { eventId: active.event_id, operatorId: BigInt(session.user.id), assignmentId: active.id };
  }

  private async resolve(session: any, rawCredential: string) {
    const assignment = session.currentAssignment;
    if (!assignment || assignment.role !== 'REFUND_OPERATOR' || !assignment.events?.id) {
      throw new ForbiddenException('Selecciona una asignación activa de Devoluciones.');
    }
    const now = new Date();
    const active = await this.prisma.event_assignments.findFirst({ where: {
      id: BigInt(assignment.id), event_id: BigInt(assignment.events.id), user_id: BigInt(session.user.id),
      role: 'REFUND_OPERATOR', status: 'ACTIVA', start_date: { lte: now }, OR: [{ end_date: null }, { end_date: { gt: now } }],
    }, select: { id: true, event_id: true } });
    if (!active) throw new ForbiddenException('Tu asignación de Devoluciones no está activa.');

    const credential = rawCredential.trim();
    if (!credential) throw new BadRequestException('Escanea una credencial válida.');
    const hash = createHash('sha256').update(credential).digest('hex');
    const scanned = await this.prisma.access_credentials.findFirst({
      where: { token_hash: hash, event_id: active.event_id },
      include: {
        tickets: { select: { id: true, beneficiary_user_id: true, event_id: true } },
        credential_assignments_credential_assignments_credential_idToaccess_credentials: {
          orderBy: [{ assigned_at: 'desc' }, { id: 'desc' }], take: 1,
          include: { users_credential_assignments_user_idTousers: { include: { media_assets_users_profile_photo_asset_idTomedia_assets: { select: { url: true } } } } },
        },
      },
    });
    if (!scanned || scanned.status === 'INVALIDADO' || !scanned.tickets || scanned.tickets.event_id !== active.event_id) {
      throw new NotFoundException('La credencial no pertenece al evento seleccionado o no es válida.');
    }
    const assigned = scanned.credential_assignments_credential_assignments_credential_idToaccess_credentials[0]?.users_credential_assignments_user_idTousers;
    const beneficiaryId = scanned.tickets.beneficiary_user_id ?? assigned?.id;
    if (!beneficiaryId) throw new NotFoundException('La credencial no tiene un beneficiario registrado.');
    const user = assigned?.id === beneficiaryId ? assigned : await this.prisma.users.findUnique({ where: { id: beneficiaryId }, include: { media_assets_users_profile_photo_asset_idTomedia_assets: { select: { url: true } } } });
    if (!user || user.status !== 'ACTIVE') throw new NotFoundException('No se encontró un beneficiario activo para esta credencial.');
    const lots = await this.prisma.wallet_lots.findMany({ where: { user_id: beneficiaryId, origin_event_id: active.event_id, remaining_amount: { gt: 0 }, OR: [{ expires_at: null }, { expires_at: { gt: now } }] }, select: { remaining_amount: true } });
    const amountCents = lots.reduce((sum, lot) => sum + Math.round(Number(lot.remaining_amount) * 100), 0);
    return { eventId: active.event_id, operatorId: BigInt(session.user.id), assignmentId: active.id, user, amountCents };
  }

  async preview(session: any, credential: string) {
    const resolved = await this.resolve(session, credential);
    return serialize({ beneficiary: { id: resolved.user.id, firstName: resolved.user.first_name, lastName: resolved.user.last_name, photoUrl: resolved.user.media_assets_users_profile_photo_asset_idTomedia_assets?.url ?? null }, eventId: resolved.eventId, refundableAmount: (resolved.amountCents / 100).toFixed(2), currency: 'BOB' });
  }

  async refund(session: any, rawCredential: string) {
    const resolved = await this.resolve(session, rawCredential);
    if (resolved.amountCents <= 0) throw new ConflictException('El beneficiario no tiene saldo disponible de este evento para devolver.');
    const amount = (resolved.amountCents / 100).toFixed(2);
    const now = new Date();
    return serialize(await this.prisma.$transaction(async (tx) => {
      // Lock this beneficiary's event lots so parallel scans cannot pay out the same balance twice.
      await tx.$queryRaw`SELECT id FROM wallet_lots WHERE user_id = ${resolved.user.id} AND origin_event_id = ${resolved.eventId} AND remaining_amount > 0 AND (expires_at IS NULL OR expires_at > ${now}) ORDER BY expires_at ASC NULLS LAST, created_at ASC, id ASC FOR UPDATE`;
      const lots = await tx.wallet_lots.findMany({ where: { user_id: resolved.user.id, origin_event_id: resolved.eventId, remaining_amount: { gt: 0 }, OR: [{ expires_at: null }, { expires_at: { gt: now } }] }, orderBy: [{ expires_at: { sort: 'asc', nulls: 'last' } }, { created_at: 'asc' }, { id: 'asc' }] });
      const lockedCents = lots.reduce((sum, lot) => sum + Math.round(Number(lot.remaining_amount) * 100), 0);
      if (lockedCents <= 0) throw new ConflictException('El saldo de este evento ya fue devuelto o no está disponible.');
      let remaining = lockedCents;
      const allocations: Array<{ lotId: bigint; cents: number }> = [];
      for (const lot of lots) {
        if (!remaining) break;
        const lotCents = Math.round(Number(lot.remaining_amount) * 100);
        allocations.push({ lotId: lot.id, cents: lotCents });
        await tx.wallet_lots.update({ where: { id: lot.id }, data: { remaining_amount: '0.00' } });
        remaining -= lotCents;
      }
      const txRecord = await tx.wallet_transactions.create({ data: { user_id: resolved.user.id, event_id: resolved.eventId, type: 'DEVOLUCION', amount: (-lockedCents / 100).toFixed(2), operator_id: resolved.operatorId, reason: 'Devolución en efectivo durante el evento', status: 'CONFIRMADA' } });
      await tx.transaction_allocations.createMany({ data: allocations.map((a) => ({ transaction_id: txRecord.id, lot_id: a.lotId, amount: (a.cents / 100).toFixed(2) })) });
      await tx.refunds.create({ data: { event_id: resolved.eventId, user_id: resolved.user.id, operator_id: resolved.operatorId, amount: (lockedCents / 100).toFixed(2), wallet_transaction_id: txRecord.id } });
      await recordAudit(tx, { actorId: resolved.operatorId, assignmentId: resolved.assignmentId, eventId: resolved.eventId, action: 'WALLET_REFUND_CASH', entity: 'refunds', entityId: txRecord.id, result: 'CONFIRMADO', reason: 'Entrega de efectivo y débito de saldo del evento.', metadata: { beneficiaryId: resolved.user.id.toString(), amount: (lockedCents / 100).toFixed(2) } });
      return { beneficiary: { id: resolved.user.id, firstName: resolved.user.first_name, lastName: resolved.user.last_name }, amount: (lockedCents / 100).toFixed(2), currency: 'BOB', transactionId: txRecord.id, handedOverInCash: true };
    }, { timeout: 30000 }));
  }

  async reverse(session: any, transactionId: bigint, cashReceivedBack: boolean) {
    if (cashReceivedBack !== true) throw new BadRequestException('Confirma que recuperaste el efectivo antes de revertir el saldo.');
    const context = await this.refundContext(session);
    return serialize(await this.prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM wallet_transactions WHERE id = ${transactionId} FOR UPDATE`;
      const refund = await tx.refunds.findFirst({ where: { wallet_transaction_id: transactionId, event_id: context.eventId }, include: { wallet_transactions: { include: { transaction_allocations: { include: { wallet_lots: true } } } } } });
      const original = refund?.wallet_transactions;
      if (!refund || !original || original.user_id !== refund.user_id || original.operator_id !== context.operatorId || original.type !== 'DEVOLUCION') throw new NotFoundException('No se encontró una devolución de tu operador para este evento.');
      if (original.status !== 'CONFIRMADA') throw new ConflictException('La devolución ya fue revertida o no está confirmada.');
      if (Date.now() - original.created_at.getTime() > 30_000) throw new ConflictException('El plazo de reversión de 30 segundos terminó.');
      const alreadyReversed = await tx.wallet_transactions.findFirst({ where: { related_transaction_id: original.id, type: 'REVERSION' }, select: { id: true } });
      if (alreadyReversed) throw new ConflictException('La devolución ya tiene una reversión registrada.');
      const cents = Math.round(Math.abs(Number(original.amount)) * 100);
      if (!cents || !original.transaction_allocations.length) throw new ConflictException('La devolución no contiene asignaciones de saldo que puedan restaurarse.');
      for (const allocation of original.transaction_allocations) {
        const lot = allocation.wallet_lots;
        const restored = Math.round(Number(lot.remaining_amount) * 100) + Math.round(Number(allocation.amount) * 100);
        await tx.wallet_lots.update({ where: { id: lot.id }, data: { remaining_amount: (restored / 100).toFixed(2) } });
      }
      const reversal = await tx.wallet_transactions.create({ data: { user_id: original.user_id, event_id: context.eventId, type: 'REVERSION', amount: (cents / 100).toFixed(2), operator_id: context.operatorId, related_transaction_id: original.id, reason: 'Reversión de devolución dentro de 30 segundos', status: 'CONFIRMADA' } });
      await tx.wallet_transactions.update({ where: { id: original.id }, data: { status: 'REVERTIDA' } });
      await recordAudit(tx, { actorId: context.operatorId, assignmentId: context.assignmentId, eventId: context.eventId, action: 'WALLET_REFUND_REVERSAL', entity: 'wallet_transactions', entityId: reversal.id, result: 'CONFIRMADO', reason: 'Reversión dentro de 30 segundos con efectivo recuperado.', metadata: { originalTransactionId: original.id.toString(), amount: (cents / 100).toFixed(2) } });
      return { transactionId: reversal.id, relatedTransactionId: original.id, amount: (cents / 100).toFixed(2), status: reversal.status, balanceRestored: true };
    }, { timeout: 30000 }));
  }
}
