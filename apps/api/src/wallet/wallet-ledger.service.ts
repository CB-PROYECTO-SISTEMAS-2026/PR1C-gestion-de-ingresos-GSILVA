import { BadRequestException, ConflictException, Injectable } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { serialize } from '../common/serialize';

type CreditInput = { userId: bigint; amount: number; type: 'RECARGA' | 'DEVOLUCION' | 'AJUSTE'; eventId?: bigint; operatorId?: bigint; expiresAt?: Date | null; reason?: string };
type DebitInput = { userId: bigint; amount: number; eventId?: bigint; operatorId?: bigint; reason?: string };
type AdjustmentInput = { userId: bigint; amount: number; direction: 'CREDITO' | 'DEBITO'; operatorId: bigint; reason: string };
const toCents = (amount: number) => {
  if (!Number.isFinite(amount) || amount <= 0 || Math.abs(amount * 100 - Math.round(amount * 100)) > 0.00001) throw new BadRequestException('El monto debe ser positivo y tener hasta dos decimales.');
  return Math.round(amount * 100);
};
const asAmount = (cents: number) => (cents / 100).toFixed(2);

@Injectable()
export class WalletLedgerService {
  constructor(private readonly prisma: PrismaService) {}

  async credit(input: CreditInput) {
    const cents = toCents(input.amount);
    if (input.expiresAt && input.expiresAt <= new Date()) throw new BadRequestException('La fecha de vencimiento debe ser futura.');
    return serialize(await this.prisma.$transaction(async (tx) => {
      const lot = await tx.wallet_lots.create({ data: { user_id: input.userId, origin_event_id: input.eventId ?? null, original_amount: asAmount(cents), remaining_amount: asAmount(cents), expires_at: input.expiresAt ?? null } });
      const transaction = await tx.wallet_transactions.create({ data: { user_id: input.userId, event_id: input.eventId ?? null, type: input.type, amount: asAmount(cents), operator_id: input.operatorId ?? null, reason: input.reason ?? null, status: 'CONFIRMADA' } });
      await tx.transaction_allocations.create({ data: { transaction_id: transaction.id, lot_id: lot.id, amount: asAmount(cents) } });
      return { transaction, lot };
    }));
  }

  async debit(input: DebitInput) {
    const cents = toCents(input.amount);
    return serialize(await this.prisma.$transaction(async (tx) => {
      const now = new Date();
      await tx.$queryRaw`SELECT id FROM wallet_lots WHERE user_id = ${input.userId} AND remaining_amount > 0 AND (expires_at IS NULL OR expires_at > ${now}) ORDER BY expires_at ASC NULLS LAST, created_at ASC, id ASC FOR UPDATE`;
      const lots = await tx.wallet_lots.findMany({ where: { user_id: input.userId, remaining_amount: { gt: 0 }, OR: [{ expires_at: null }, { expires_at: { gt: now } }] }, orderBy: [{ expires_at: { sort: 'asc', nulls: 'last' } }, { created_at: 'asc' }, { id: 'asc' }] });
      const available = lots.reduce((sum, lot) => sum + Math.round(Number(lot.remaining_amount) * 100), 0);
      if (available < cents) throw new ConflictException('Saldo insuficiente.');
      let left = cents;
      const allocations: Array<{ lotId: bigint; amountCents: number }> = [];
      for (const lot of lots) {
        if (!left) break;
        const lotCents = Math.round(Number(lot.remaining_amount) * 100);
        const allocated = Math.min(lotCents, left);
        const remaining = lotCents - allocated;
        await tx.wallet_lots.update({ where: { id: lot.id }, data: { remaining_amount: asAmount(remaining) } });
        allocations.push({ lotId: lot.id, amountCents: allocated });
        left -= allocated;
      }
      const transaction = await tx.wallet_transactions.create({ data: { user_id: input.userId, event_id: input.eventId ?? null, type: 'COMPRA', amount: asAmount(-cents), operator_id: input.operatorId ?? null, reason: input.reason ?? null, status: 'CONFIRMADA' } });
      await tx.transaction_allocations.createMany({ data: allocations.map((allocation) => ({ transaction_id: transaction.id, lot_id: allocation.lotId, amount: asAmount(allocation.amountCents) })) });
      return { transaction, allocations };
    }, { timeout: 30000 }));
  }

  async adjust(input: AdjustmentInput) {
    const cents = toCents(input.amount);
    const reason = input.reason.trim();
    if (!reason || reason.length > 255) throw new BadRequestException('El motivo es obligatorio y debe tener hasta 255 caracteres.');
    return serialize(await this.prisma.$transaction(async (tx) => {
      const target = await tx.users.findUnique({ where: { id: input.userId }, select: { id: true } });
      if (!target) throw new BadRequestException('No se encontró el usuario indicado.');
      const value = asAmount(cents);
      if (input.direction === 'CREDITO') {
        const lot = await tx.wallet_lots.create({ data: { user_id: input.userId, origin_event_id: null, original_amount: value, remaining_amount: value } });
        const transaction = await tx.wallet_transactions.create({ data: { user_id: input.userId, type: 'AJUSTE', amount: value, operator_id: input.operatorId, reason, status: 'CONFIRMADA' } });
        await tx.transaction_allocations.create({ data: { transaction_id: transaction.id, lot_id: lot.id, amount: value } });
        return { transaction, lot };
      }
      const now = new Date();
      await tx.$queryRaw`SELECT id FROM wallet_lots WHERE user_id = ${input.userId} AND remaining_amount > 0 AND (expires_at IS NULL OR expires_at > ${now}) ORDER BY expires_at ASC NULLS LAST, created_at ASC, id ASC FOR UPDATE`;
      const lots = await tx.wallet_lots.findMany({ where: { user_id: input.userId, remaining_amount: { gt: 0 }, OR: [{ expires_at: null }, { expires_at: { gt: now } }] }, orderBy: [{ expires_at: { sort: 'asc', nulls: 'last' } }, { created_at: 'asc' }, { id: 'asc' }] });
      const available = lots.reduce((sum, lot) => sum + Math.round(Number(lot.remaining_amount) * 100), 0);
      if (available < cents) throw new ConflictException('El ajuste excede el saldo disponible.');
      let left = cents;
      const allocations: Array<{ lotId: bigint; amountCents: number }> = [];
      for (const lot of lots) {
        if (!left) break;
        const part = Math.min(Math.round(Number(lot.remaining_amount) * 100), left);
        await tx.wallet_lots.update({ where: { id: lot.id }, data: { remaining_amount: asAmount(Math.round(Number(lot.remaining_amount) * 100) - part) } });
        allocations.push({ lotId: lot.id, amountCents: part });
        left -= part;
      }
      const transaction = await tx.wallet_transactions.create({ data: { user_id: input.userId, type: 'AJUSTE', amount: asAmount(-cents), operator_id: input.operatorId, reason, status: 'CONFIRMADA' } });
      await tx.transaction_allocations.createMany({ data: allocations.map((allocation) => ({ transaction_id: transaction.id, lot_id: allocation.lotId, amount: asAmount(allocation.amountCents) })) });
      return { transaction, allocations };
    }, { timeout: 30000 }));
  }
}
