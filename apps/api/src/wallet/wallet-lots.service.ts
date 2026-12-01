import { BadRequestException, ForbiddenException, Injectable } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { serialize } from '../common/serialize';

@Injectable()
export class WalletLotsService {
  constructor(private readonly prisma: PrismaService) {}

  async mine(session: any, originEventId?: string) {
    const userId = BigInt(session?.user?.id ?? 0);
    if (!userId) throw new ForbiddenException('Inicia sesión para consultar tu saldo.');
    let eventId: bigint | undefined;
    if (originEventId !== undefined && originEventId !== '') {
      if (!/^\d+$/.test(originEventId)) throw new BadRequestException('El evento de origen no es válido.');
      eventId = BigInt(originEventId);
    }
    const now = new Date();
    const lots = await this.prisma.wallet_lots.findMany({
      where: { user_id: userId, ...(eventId ? { origin_event_id: eventId } : {}) },
      select: { id: true, origin_event_id: true, original_amount: true, remaining_amount: true, expires_at: true, created_at: true, events: { select: { id: true, name: true } } },
      orderBy: [{ expires_at: { sort: 'asc', nulls: 'last' } }, { created_at: 'asc' }, { id: 'asc' }],
    });
    const items = lots.map((lot) => {
      const expired = lot.expires_at !== null && lot.expires_at <= now;
      const remaining = Number(lot.remaining_amount);
      const available = expired ? 0 : remaining;
      return { id: lot.id, originEvent: lot.events, originalAmount: lot.original_amount, remainingAmount: lot.remaining_amount, availableAmount: available.toFixed(2), expiresAt: lot.expires_at, createdAt: lot.created_at, status: expired ? 'VENCIDO' : remaining <= 0 ? 'AGOTADO' : 'VIGENTE' };
    });
    const availableAmount = items.reduce((total, lot) => total + Number(lot.availableAmount), 0);
    return serialize({ availableAmount: availableAmount.toFixed(2), items });
  }
}
