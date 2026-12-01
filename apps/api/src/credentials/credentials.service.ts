import { BadRequestException, ConflictException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { createCipheriv, createHash, randomBytes } from 'node:crypto';
import { PrismaService } from '../prisma/prisma.service';
import { serialize } from '../common/serialize';
import { hashCredentialToken } from './credential-token';
import { calculateBatchQuantity, validateBatchQuantity } from './batch-rules';

@Injectable()
export class CredentialsService {
  constructor(private readonly prisma: PrismaService) {}

  private assertAdmin(session: any) {
    if (session?.user?.globalRole !== 'ADMIN') throw new ForbiddenException('Solo administración puede generar lotes QR.');
  }

  private encrypt(token: string) {
    const key = createHash('sha256').update(`uma-credentials-v1:${process.env.AUTH_SECRET || 'dev-only-change-me'}`).digest();
    const iv = randomBytes(12);
    const cipher = createCipheriv('aes-256-gcm', key, iv);
    const encrypted = Buffer.concat([cipher.update(token, 'utf8'), cipher.final()]);
    return Buffer.concat([iv, cipher.getAuthTag(), encrypted]).toString('base64url');
  }

  async createBatch(session: any, eventId: bigint, reserveQuantity: number) {
    this.assertAdmin(session);
    if (!Number.isInteger(reserveQuantity) || reserveQuantity < 0 || reserveQuantity > 500) {
      throw new BadRequestException('La reserva adicional debe estar entre 0 y 500.');
    }

    return serialize(await this.prisma.$transaction(async tx => {
      await tx.$queryRaw`SELECT id FROM events WHERE id = ${eventId} FOR UPDATE`;
      const event = await tx.events.findUnique({ where: { id: eventId }, select: { id: true, access_mode: true } });
      if (!event) throw new NotFoundException('Evento no encontrado.');
      if (event.access_mode !== 'PHYSICAL_WRISTBAND') throw new ConflictException('El evento no está configurado para manillas físicas.');

      const confirmed = await tx.tickets.count({
        where: { event_id: eventId, status: 'VALIDA', access_mode: 'PHYSICAL', orders: { status: 'APROBADA' } },
      });
      const printed = await tx.access_credentials.count({
        where: { event_id: eventId, type: 'PHYSICAL', status: { in: ['GENERADO', 'DISPONIBLE', 'ASIGNADO', 'ACTIVO'] } },
      });
      const quantity = calculateBatchQuantity(confirmed, reserveQuantity, printed);
      try {
        validateBatchQuantity(quantity);
      } catch (error) {
        if (quantity > 500) throw new BadRequestException((error as Error).message);
        throw new ConflictException((error as Error).message);
      }

      const batch = await tx.qr_batches.create({
        data: { event_id: eventId, quantity, reserve_quantity: reserveQuantity, created_by: BigInt(session.user.id) },
      });
      const existing = await tx.access_credentials.count({ where: { event_id: eventId, type: 'PHYSICAL' } });
      const credentials = Array.from({ length: quantity }, (_, index) => {
        const token = randomBytes(32).toString('base64url');
        return {
          event_id: eventId,
          batch_id: batch.id,
          type: 'PHYSICAL',
          status: 'DISPONIBLE',
          public_code: `E${eventId}-${String(existing + index + 1).padStart(5, '0')}`,
          token_hash: hashCredentialToken(token),
          token_ciphertext: this.encrypt(token),
        };
      });
      await tx.access_credentials.createMany({ data: credentials });
      return { id: batch.id, quantity, reserveQuantity };
    }, { timeout: 60_000 }));
  }

  async batches(session: any, eventId: bigint) {
    this.assertAdmin(session);
    return serialize(await this.prisma.qr_batches.findMany({
      where: { event_id: eventId },
      select: { id: true, quantity: true, reserve_quantity: true, created_at: true },
      orderBy: { created_at: 'desc' },
    }));
  }
}
