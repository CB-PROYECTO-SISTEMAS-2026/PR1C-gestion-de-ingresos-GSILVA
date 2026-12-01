import { BadRequestException, ConflictException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { createCipheriv, createDecipheriv, createHash, randomBytes } from 'node:crypto';
import { PrismaService } from '../prisma/prisma.service';
import { serialize } from '../common/serialize';
import { requireSupervisor, type SessionUser } from '../common/event-staff';
import { hashCredentialToken, isCredentialToken } from './credential-token';
import { calculateBatchQuantity, validateBatchQuantity } from './batch-rules';
import { generateBatchPdf } from './batch-pdf';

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

  private decrypt(value: string | null) {
    if (!value) throw new ConflictException('Este QR antiguo no se puede imprimir de nuevo.');
    const key = createHash('sha256').update(`uma-credentials-v1:${process.env.AUTH_SECRET || 'dev-only-change-me'}`).digest();
    const data = Buffer.from(value, 'base64url');
    const decipher = createDecipheriv('aes-256-gcm', key, data.subarray(0, 12));
    decipher.setAuthTag(data.subarray(12, 28));
    return Buffer.concat([decipher.update(data.subarray(28)), decipher.final()]).toString('utf8');
  }

  async createBatch(session: any, eventId: bigint, reserveQuantity: number, sizeMm: number) {
    this.assertAdmin(session);
    if (!Number.isInteger(reserveQuantity) || reserveQuantity < 0 || reserveQuantity > 500) {
      throw new BadRequestException('La reserva adicional debe estar entre 0 y 500.');
    }
    if (!Number.isInteger(sizeMm) || sizeMm < 20 || sizeMm > 50) {
      throw new BadRequestException('El tamaño del QR debe estar entre 20 y 50 milímetros.');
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
        data: { event_id: eventId, quantity, reserve_quantity: reserveQuantity, size_mm: String(sizeMm), created_by: BigInt(session.user.id) },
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
      select: { id: true, quantity: true, reserve_quantity: true, size_mm: true, created_at: true },
      orderBy: { created_at: 'desc' },
    }));
  }

  async batchPdf(session: any, eventId: bigint, batchId: bigint) {
    this.assertAdmin(session);
    const batch = await this.prisma.qr_batches.findFirst({
      where: { id: batchId, event_id: eventId },
      select: { size_mm: true, access_credentials: { select: { public_code: true, token_ciphertext: true }, orderBy: { id: 'asc' } } },
    });
    if (!batch) throw new NotFoundException('Lote QR no encontrado para este evento.');

    const credentials = batch.access_credentials.map(credential => ({
      publicCode: credential.public_code,
      token: this.decrypt(credential.token_ciphertext),
    }));
    return generateBatchPdf(credentials, Number(batch.size_mm || 25));
  }

  async candidates(session: SessionUser, eventId: bigint, query: string) {
    await requireSupervisor(this.prisma, session, eventId, 'MANILLAS', 'Se requiere una asignación de Supervisor de Manillas para este evento.');
    const search = query?.trim();
    if (!search || search.length < 2) throw new BadRequestException('Escribe al menos 2 caracteres para buscar.');
    const tickets = await this.prisma.tickets.findMany({
      where: {
        event_id: eventId, status: 'VALIDA', access_mode: 'PHYSICAL', beneficiary_user_id: { not: null },
        orders: { status: 'APROBADA' }, access_credentials: { none: { status: 'ACTIVO' } },
        OR: [
          { beneficiary_name: { contains: search, mode: 'insensitive' } },
          { beneficiary_email: { contains: search, mode: 'insensitive' } },
          { users: { document_number: { contains: search, mode: 'insensitive' } } },
        ],
      },
      select: {
        id: true, beneficiary_name: true,
        users: { select: { id: true, first_name: true, last_name: true, document_number: true, media_assets_users_profile_photo_asset_idTomedia_assets: { select: { url: true } } } },
        ticket_types: { select: { name: true } },
      },
      take: 25,
      orderBy: { created_at: 'desc' },
    });
    return serialize(tickets);
  }

  async assign(session: SessionUser, eventId: bigint, ticketId: bigint, token: string) {
    const assignmentId = await requireSupervisor(this.prisma, session, eventId, 'MANILLAS', 'Se requiere una asignación de Supervisor de Manillas para este evento.');
    if (!isCredentialToken(token)) throw new BadRequestException('El QR escaneado no es válido.');
    const actorUserId = BigInt(session.user.id);
    return serialize(await this.prisma.$transaction(async tx => {
      await tx.$queryRaw`SELECT id FROM events WHERE id = ${eventId} FOR UPDATE`;
      const ticket = await tx.tickets.findFirst({
        where: { id: ticketId, event_id: eventId, status: 'VALIDA', access_mode: 'PHYSICAL', beneficiary_user_id: { not: null }, orders: { status: 'APROBADA' } },
        select: { id: true, beneficiary_user_id: true },
      });
      if (!ticket?.beneficiary_user_id) throw new NotFoundException('Entrada física aprobada y reclamada no encontrada.');
      const credential = await tx.access_credentials.findUnique({ where: { token_hash: hashCredentialToken(token) } });
      if (!credential || credential.event_id !== eventId || credential.type !== 'PHYSICAL' || credential.status !== 'DISPONIBLE' || credential.ticket_id) {
        throw new ConflictException('Este QR no está disponible para este evento.');
      }
      const active = await tx.access_credentials.findFirst({ where: { ticket_id: ticketId, status: 'ACTIVO' }, select: { id: true } });
      if (active) throw new ConflictException('La entrada ya tiene una manilla activa.');
      const updated = await tx.access_credentials.update({ where: { id: credential.id }, data: { ticket_id: ticketId, status: 'ACTIVO' } });
      await tx.credential_assignments.create({ data: {
        credential_id: updated.id, ticket_id: ticketId, user_id: ticket.beneficiary_user_id,
        assigned_by: actorUserId, reason: 'Asignación inicial',
      } });
      return { id: updated.id, publicCode: updated.public_code, ticketId };
    }, { timeout: 60_000 }));
  }
}
