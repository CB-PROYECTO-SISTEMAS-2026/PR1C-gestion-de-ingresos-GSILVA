import { BadRequestException, ConflictException, ForbiddenException, Injectable } from '@nestjs/common';
import { createHash } from 'node:crypto';
import { PrismaService } from '../prisma/prisma.service';
import { serialize } from '../common/serialize';
import { recordAudit } from '../common/audit-log';

const centsFor = (value: string) => {
  if (!/^\d+(?:\.\d{1,2})?$/.test(value)) throw new BadRequestException('Ingresa un monto válido con hasta dos decimales.');
  const cents = Math.round(Number(value) * 100);
  if (!Number.isSafeInteger(cents) || cents < 1) throw new BadRequestException('El monto debe ser mayor que cero.');
  return cents;
};

@Injectable()
export class WalletRechargeService {
  constructor(private readonly prisma: PrismaService) {}

  async recharge(session: any, eventId: bigint, input: { token: string; amount: string; requestId: string }) {
    const operatorId = BigInt(session?.user?.id ?? 0);
    if (!operatorId) throw new ForbiddenException('Inicia sesión para registrar recargas.');
    const token = input.token.trim();
    if (!token) throw new BadRequestException('Escanea el QR del usuario.');
    const cents = centsFor(input.amount);
    const amount = (cents / 100).toFixed(2);
    const reason = `RECARGA_QR:${input.requestId}`;
    return serialize(await this.prisma.$transaction(async (tx) => {
      const now = new Date();
      const assignment = await tx.event_assignments.findFirst({ where: { user_id: operatorId, event_id: eventId, role: 'RECARGADOR', status: 'ACTIVA', start_date: { lte: now }, OR: [{ end_date: null }, { end_date: { gt: now } }] }, select: { id: true } });
      if (!assignment) throw new ForbiddenException('Necesitas una asignación activa de Recargador para este evento.');
      const qrHash = createHash('sha256').update(token).digest('hex');
      const credential = await tx.access_credentials.findFirst({ where: { event_id: eventId, token_hash: qrHash, type: { in: ['PHYSICAL', 'VIRTUAL'] }, status: { in: ['ASIGNADO', 'ACTIVO'] } }, select: { id: true, tickets: { select: { id: true, event_id: true, status: true, beneficiary_user_id: true, users: { select: { id: true, first_name: true, last_name: true } } } } } });
      const ticket = credential?.tickets;
      if (!credential || !ticket || ticket.event_id !== eventId || ticket.status !== 'APROBADO' || !ticket.beneficiary_user_id || !ticket.users) throw new BadRequestException('QR inválido o sin entrada aprobada para este evento.');
      await tx.$queryRaw`SELECT id FROM users WHERE id = ${ticket.beneficiary_user_id} FOR UPDATE`;
      const prior = await tx.wallet_transactions.findFirst({ where: { user_id: ticket.beneficiary_user_id, event_id: eventId, operator_id: operatorId, type: 'RECARGA', reason }, select: { id: true } });
      if (prior) {
        await recordAudit(tx, { actorId: operatorId, assignmentId: assignment.id, eventId, action: 'WALLET_RECHARGE', entity: 'wallet_transactions', entityId: prior.id, result: 'DUPLICADO', reason: 'Solicitud repetida; se devolvió el movimiento existente.', metadata: { amount, beneficiaryId: ticket.users.id.toString() } });
        return { duplicate: true, transactionId: prior.id, user: { id: ticket.users.id, firstName: ticket.users.first_name, lastName: ticket.users.last_name }, amount };
      }
      const lot = await tx.wallet_lots.create({ data: { user_id: ticket.beneficiary_user_id, origin_event_id: eventId, original_amount: amount, remaining_amount: amount } });
      const transaction = await tx.wallet_transactions.create({ data: { user_id: ticket.beneficiary_user_id, event_id: eventId, type: 'RECARGA', amount, operator_id: operatorId, reason, status: 'CONFIRMADA' } });
      await tx.transaction_allocations.create({ data: { transaction_id: transaction.id, lot_id: lot.id, amount } });
      await recordAudit(tx, { actorId: operatorId, assignmentId: assignment.id, eventId, action: 'WALLET_RECHARGE', entity: 'wallet_transactions', entityId: transaction.id, result: 'CONFIRMADO', reason: 'Recarga mediante QR.', metadata: { amount, beneficiaryId: ticket.users.id.toString() } });
      return { duplicate: false, transactionId: transaction.id, lotId: lot.id, user: { id: ticket.users.id, firstName: ticket.users.first_name, lastName: ticket.users.last_name }, amount };
    }, { timeout: 30000 }));
  }
}
