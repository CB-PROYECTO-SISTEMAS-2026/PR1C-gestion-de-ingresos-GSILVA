import { BadRequestException, ConflictException, ForbiddenException, Injectable } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { recordAudit } from '../common/audit-log';
import { serialize } from '../common/serialize';

@Injectable()
export class WalletWithdrawalService {
  constructor(private readonly prisma: PrismaService) {}

  async mine(session: any) {
    const userId = BigInt(session?.user?.id ?? 0);
    if (!userId) throw new ForbiddenException('Inicia sesión para consultar tus solicitudes.');
    return serialize(await this.prisma.withdrawal_requests.findMany({ where: { user_id: userId }, include: { events: { select: { id: true, name: true, end_at: true } } }, orderBy: [{ created_at: 'desc' }, { id: 'desc' }], take: 50 }));
  }

  async request(session: any, eventId: bigint, method: 'EFECTIVO' | 'TRANSFERENCIA') {
    const userId = BigInt(session?.user?.id ?? 0);
    if (!userId) throw new ForbiddenException('Inicia sesión para solicitar un retiro.');
    const now = new Date();
    return serialize(await this.prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT pg_advisory_xact_lock(hashtext(${`withdrawal:${userId}:${eventId}`}))`;
      const event = await tx.events.findUnique({ where: { id: eventId }, select: { id: true, name: true, end_at: true } });
      if (!event) throw new BadRequestException('No se encontró el evento indicado.');
      const expiresAt = new Date(event.end_at.getTime() + 30 * 86400000);
      if (now < event.end_at) throw new ConflictException('La solicitud solo puede registrarse después de que termine el evento.');
      if (now >= expiresAt) throw new ConflictException('El plazo para solicitar el saldo terminó al vencer el saldo del evento.');
      const pending = await tx.withdrawal_requests.findFirst({ where: { user_id: userId, event_id: eventId, status: { in: ['PENDIENTE', 'PROCESANDO'] } }, select: { id: true } });
      if (pending) throw new ConflictException('Ya tienes una solicitud pendiente para este evento.');
      const lots = await tx.wallet_lots.findMany({ where: { user_id: userId, origin_event_id: eventId, remaining_amount: { gt: 0 }, OR: [{ expires_at: null }, { expires_at: { gt: now } }] }, select: { remaining_amount: true } });
      const cents = lots.reduce((sum, lot) => sum + Math.round(Number(lot.remaining_amount) * 100), 0);
      if (cents <= 0) throw new ConflictException('No tienes saldo disponible de este evento para solicitar.');
      const amount = (cents / 100).toFixed(2);
      const request = await tx.withdrawal_requests.create({ data: { user_id: userId, event_id: eventId, amount, method, status: 'PENDIENTE' } });
      await recordAudit(tx, { actorId: userId, eventId, action: 'WITHDRAWAL_REQUEST', entity: 'withdrawal_requests', entityId: request.id, result: 'PENDIENTE', reason: 'Solicitud post-evento pendiente de revisión manual; no constituye aprobación ni pago.', metadata: { amount, method } });
      return { ...request, event: { id: event.id, name: event.name }, requiresManualReview: true, balanceDebited: false };
    }, { timeout: 30000 }));
  }
}
