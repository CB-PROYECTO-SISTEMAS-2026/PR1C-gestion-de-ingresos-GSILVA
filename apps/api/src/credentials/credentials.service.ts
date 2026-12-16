import { BadRequestException, ConflictException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { createCipheriv, createDecipheriv, createHash, randomBytes } from 'node:crypto';
import { PDFDocument, StandardFonts, rgb } from 'pdf-lib';
import * as QRCode from 'qrcode';
import { PrismaService } from '../prisma/prisma.service';
import { serialize } from '../common/serialize';
import { scopesGranting, type SessionUser } from '../common/event-staff';
import { requireOperation } from '../common/operation-window';
import { recordAudit } from '../audit/audit.service';
import { hashCredentialToken as hashToken, isCredentialToken } from './credential-token';

const wristbandDenied = 'Se requiere asignación de supervisor de manillas para este evento.';
export const A4 = { width: 595.28, height: 841.89 };
export const QR_SIZE_LIMITS_MM = { min: 20, max: 50 };

/**
 * Distribución de un lote en A4. El QR impreso es SIEMPRE cuadrado y mide exactamente `sizeMm` (incluida su zona
 * de silencio); debajo va el código humano. Las celdas dejan al menos 4 mm entre QR para cortar sin dañar el margen.
 */
export function qrLayout(sizeMm: number) {
  if (!Number.isFinite(sizeMm) || sizeMm < QR_SIZE_LIMITS_MM.min || sizeMm > QR_SIZE_LIMITS_MM.max) throw new BadRequestException(`El tamaño debe estar entre ${QR_SIZE_LIMITS_MM.min / 10} y ${QR_SIZE_LIMITS_MM.max / 10} cm.`);
  const mm = 72 / 25.4;
  const qrPoints = sizeMm * mm;
  const padding = 2 * mm;
  const labelHeight = 6 * mm;
  const cellWidth = qrPoints + padding * 2;
  const cellHeight = qrPoints + labelHeight + padding;
  const margin = 10 * mm;
  const cols = Math.max(1, Math.floor((A4.width - margin * 2) / cellWidth));
  const rows = Math.max(1, Math.floor((A4.height - margin * 2) / cellHeight));
  const offsetX = (A4.width - cols * cellWidth) / 2;
  return {
    qrPoints, padding, labelHeight, cellWidth, cellHeight, cols, rows, perPage: cols * rows,
    codeSize: sizeMm >= 30 ? 8 : 6.5,
    position: (index: number) => ({ x: offsetX + (index % cols) * cellWidth, y: A4.height - margin - (Math.floor(index / cols) + 1) * cellHeight }),
  };
}
const tokenKey = () => createHash('sha256').update(`uma-credentials-v1:${process.env.AUTH_SECRET || 'dev-only-change-me'}`).digest();

@Injectable()
export class CredentialsService {
  constructor(private readonly prisma: PrismaService) {}

  private encrypt(token: string) {
    const iv = randomBytes(12);
    const cipher = createCipheriv('aes-256-gcm', tokenKey(), iv);
    const encrypted = Buffer.concat([cipher.update(token, 'utf8'), cipher.final()]);
    return Buffer.concat([iv, cipher.getAuthTag(), encrypted]).toString('base64url');
  }

  private decrypt(value: string | null) {
    if (!value) throw new ConflictException('Esta credencial antigua no se puede reimprimir.');
    const data = Buffer.from(value, 'base64url');
    const decipher = createDecipheriv('aes-256-gcm', tokenKey(), data.subarray(0, 12));
    decipher.setAuthTag(data.subarray(12, 28));
    return Buffer.concat([decipher.update(data.subarray(28)), decipher.final()]).toString('utf8');
  }

  async issueVirtualForTickets(tx: Prisma.TransactionClient, ticketIds: bigint[], eventId: bigint) {
    if (!ticketIds.length) return;
    const existing = await tx.access_credentials.findFirst({ where: { ticket_id: { in: ticketIds }, status: { in: ['ASIGNADO', 'ACTIVO'] } }, select: { id: true } });
    if (existing) throw new ConflictException('La entrada ya tiene una credencial activa.');
    const credentials = ticketIds.map(ticketId => {
      const token = randomBytes(32).toString('base64url');
      return {
        event_id: eventId, ticket_id: ticketId, type: 'VIRTUAL', status: 'ACTIVO',
        public_code: `V-${ticketId}`, token_hash: hashToken(token), token_ciphertext: this.encrypt(token),
      };
    });
    await tx.access_credentials.createMany({ data: credentials });
  }

  async virtualFor(ticketId: bigint, userId: bigint) {
    const ticket = await this.prisma.tickets.findFirst({
      where: { id: ticketId, beneficiary_user_id: userId, status: 'VALIDA', orders: { status: 'APROBADA' }, access_mode: 'VIRTUAL' },
      select: { id: true, event_id: true },
    });
    if (!ticket) throw new NotFoundException('Entrada virtual no disponible.');
    const credential = await this.prisma.access_credentials.findFirst({
      where: { ticket_id: ticketId, event_id: ticket.event_id, type: 'VIRTUAL', status: 'ACTIVO' },
      select: { public_code: true, token_ciphertext: true },
    });
    if (!credential) throw new NotFoundException('La credencial virtual aún no está disponible.');
    return { publicCode: credential.public_code, token: this.decrypt(credential.token_ciphertext) };
  }

  private assertAdmin(session: any) {
    if (session?.user?.globalRole !== 'ADMIN') throw new ForbiddenException('Solo administración puede generar lotes QR.');
  }

  /** Solo supervisores de manillas del evento, dentro de su ventana y con el evento abierto. Administración no entrega manillas. */
  private async assertWristbands(session: SessionUser, eventId: bigint) {
    const { assignmentId } = await requireOperation(this.prisma, { userId: BigInt(session.user.id), eventId, roles: ['SUPERVISOR'], scopes: scopesGranting('MANILLAS'), kind: 'WRISTBAND', deniedMessage: wristbandDenied });
    return assignmentId;
  }

  async createBatch(session: any, eventId: bigint, requestedQuantity: number, reserveQuantity: number, sizeMm: number) {
    this.assertAdmin(session);
    if (!Number.isInteger(requestedQuantity) || requestedQuantity < 1 || requestedQuantity > 500) throw new BadRequestException('La cantidad del lote debe estar entre 1 y 500.');
    if (!Number.isInteger(reserveQuantity) || reserveQuantity < 0 || reserveQuantity > 500) throw new BadRequestException('La reserva adicional debe estar entre 0 y 500.');
    if (!Number.isInteger(sizeMm) || sizeMm < 20 || sizeMm > 50) throw new BadRequestException('El tamaño debe estar entre 20 y 50 mm.');
    return serialize(await this.prisma.$transaction(async tx => {
      await tx.$queryRaw`SELECT id FROM events WHERE id = ${eventId} FOR UPDATE`;
      const event = await tx.events.findUnique({ where: { id: eventId }, select: { id: true, access_mode: true } });
      if (!event) throw new NotFoundException('Evento no encontrado.');
      const confirmed = await tx.tickets.count({ where: { event_id: eventId, status: 'VALIDA', access_mode: 'PHYSICAL', orders: { status: 'APROBADA' } } });
      if (event.access_mode !== 'PHYSICAL_WRISTBAND' && confirmed === 0) throw new ConflictException('Este evento no tiene entradas físicas confirmadas.');
      const printed = await tx.access_credentials.count({ where: { event_id: eventId, type: 'PHYSICAL', status: { in: ['GENERADO', 'DISPONIBLE', 'ASIGNADO', 'ACTIVO'] } } });
      const pending = Math.max(0, confirmed + reserveQuantity - printed);
      if (requestedQuantity > pending) throw new ConflictException(`Solo quedan ${pending} QR pendientes para entradas confirmadas y reserva.`);
      const quantity = requestedQuantity;
      const batch = await tx.qr_batches.create({ data: { event_id: eventId, quantity, reserve_quantity: reserveQuantity, size_mm: String(sizeMm), created_by: BigInt(session.user.id) } });
      const used = await tx.access_credentials.count({ where: { event_id: eventId, type: 'PHYSICAL' } });
      const credentials = Array.from({ length: quantity }, (_, i) => {
        const token = randomBytes(32).toString('base64url');
        return {
          event_id: eventId, batch_id: batch.id, type: 'PHYSICAL', status: 'DISPONIBLE',
          public_code: `E${eventId}-${String(used + i + 1).padStart(5, '0')}`,
          token_hash: hashToken(token), token_ciphertext: this.encrypt(token),
        };
      });
      await tx.access_credentials.createMany({ data: credentials });
      return { id: batch.id, quantity, reserveQuantity, sizeMm };
    }, { timeout: 60_000 }));
  }

  async batches(session: any, eventId: bigint) {
    this.assertAdmin(session);
    const [batches, confirmed, generated] = await Promise.all([
      this.prisma.qr_batches.findMany({ where: { event_id: eventId }, select: { id: true, quantity: true, reserve_quantity: true, size_mm: true, created_at: true }, orderBy: { created_at: 'desc' } }),
      this.prisma.tickets.count({ where: { event_id: eventId, status: 'VALIDA', access_mode: 'PHYSICAL', orders: { status: 'APROBADA' } } }),
      this.prisma.access_credentials.count({ where: { event_id: eventId, type: 'PHYSICAL', status: { in: ['GENERADO', 'DISPONIBLE', 'ASIGNADO', 'ACTIVO'] } } }),
    ]);
    return serialize({ batches, confirmed, generated, pending: Math.max(0, confirmed - generated) });
  }

  async batchPdf(session: any, eventId: bigint, batchId: bigint) {
    this.assertAdmin(session);
    const batch = await this.prisma.qr_batches.findFirst({ where: { id: batchId, event_id: eventId }, select: { size_mm: true, events: { select: { name: true } }, access_credentials: { select: { public_code: true, token_ciphertext: true }, orderBy: { id: 'asc' } } } });
    if (!batch) throw new NotFoundException('Lote no encontrado.');
    const layout = qrLayout(Number(batch.size_mm || 30));
    const pdf = await PDFDocument.create();
    const bold = await pdf.embedFont(StandardFonts.HelveticaBold);
    const regular = await pdf.embedFont(StandardFonts.Helvetica);
    const eventLabel = batch.events.name.normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^\x20-\x7E]/g, '').slice(0, 28).toUpperCase();
    let page = pdf.addPage([A4.width, A4.height]);
    for (let i = 0; i < batch.access_credentials.length; i++) {
      if (i > 0 && i % layout.perPage === 0) page = pdf.addPage([A4.width, A4.height]);
      const { x, y } = layout.position(i % layout.perPage);
      const credential = batch.access_credentials[i];
      // Alta resolución y margen de 4 módulos (zona de silencio estándar) dentro del cuadrado impreso.
      const png = await QRCode.toBuffer(this.decrypt(credential.token_ciphertext), { type: 'png', errorCorrectionLevel: 'M', margin: 4, width: 600, color: { dark: '#000000', light: '#FFFFFF' } });
      const image = await pdf.embedPng(png);
      // Guía de corte gris claro alrededor de la celda: no toca el área del QR.
      page.drawRectangle({ x, y, width: layout.cellWidth, height: layout.cellHeight, borderColor: rgb(0.82, 0.82, 0.86), borderWidth: 0.4, borderDashArray: [2, 2] });
      page.drawImage(image, { x: x + layout.padding, y: y + layout.labelHeight, width: layout.qrPoints, height: layout.qrPoints });
      page.drawText(credential.public_code, { x: x + layout.padding, y: y + layout.labelHeight - 10, size: layout.codeSize, font: bold, color: rgb(0, 0, 0) });
      if (layout.qrPoints >= 70) page.drawText(eventLabel, { x: x + layout.padding, y: y + layout.labelHeight - 17, size: 5, font: regular, color: rgb(0.35, 0.35, 0.4) });
    }
    return Buffer.from(await pdf.save());
  }

  async candidates(session: SessionUser, eventId: bigint, query: string) {
    await this.assertWristbands(session, eventId);
    const q = query?.trim();
    if (!q || q.length < 2) throw new BadRequestException('Escribe al menos 2 caracteres para buscar.');
    const tickets = await this.prisma.tickets.findMany({ where: {
      event_id: eventId, status: 'VALIDA', access_mode: 'PHYSICAL', beneficiary_user_id: { not: null }, orders: { status: 'APROBADA' },
      OR: [{ beneficiary_name: { contains: q, mode: 'insensitive' } }, { beneficiary_email: { contains: q, mode: 'insensitive' } }, { users: { document_number: { contains: q, mode: 'insensitive' } } }],
    }, select: { id: true, beneficiary_name: true, users: { select: { id: true, first_name: true, last_name: true, document_number: true, media_assets_users_profile_photo_asset_idTomedia_assets: { select: { url: true } } } }, ticket_types: { select: { name: true } }, access_credentials: { where: { status: 'ACTIVO' }, select: { id: true, public_code: true } } }, take: 25, orderBy: { created_at: 'desc' } });
    return serialize(tickets);
  }

  /** Asignación inicial o reposición. Bloquea el evento para que dos puestos no entreguen el mismo QR disponible. */
  async assign(session: SessionUser, eventId: bigint, ticketId: bigint, token: string, reason?: string) {
    const assignmentId = await this.assertWristbands(session, eventId);
    if (!isCredentialToken(token)) throw new BadRequestException('El QR escaneado no es válido.');
    if (reason !== undefined && (reason.trim().length < 3 || reason.length > 255)) throw new BadRequestException('Describe el motivo de reposición.');
    const actorUserId = BigInt(session.user.id);
    return serialize(await this.prisma.$transaction(async tx => {
      await tx.$queryRaw`SELECT id FROM events WHERE id = ${eventId} FOR UPDATE`;
      const ticket = await this.physicalTicket(tx, eventId, ticketId);
      const credential = await tx.access_credentials.findUnique({ where: { token_hash: hashToken(token) } });
      if (!credential || credential.event_id !== eventId || credential.type !== 'PHYSICAL' || credential.status !== 'DISPONIBLE' || credential.ticket_id) throw new ConflictException('Este QR no está disponible para este evento.');
      const previous = await tx.access_credentials.findFirst({ where: { ticket_id: ticketId, status: 'ACTIVO' } });
      if (reason && !previous) throw new ConflictException('La entrada no tiene una manilla activa que reemplazar.');
      if (!reason && previous) throw new ConflictException('La entrada ya tiene una manilla activa. Usa reposición.');
      const audit = { eventId, actorUserId, actorAssignmentId: assignmentId, entityType: 'ACCESS_CREDENTIAL', result: 'SUCCESS' as const };
      if (previous) {
        await tx.access_credentials.update({ where: { id: previous.id }, data: { status: 'INVALIDADO' } });
        await recordAudit(tx, { ...audit, action: 'QR_INVALIDADO', entityId: previous.id, reason: reason!.trim(),
          metadata: { ticketId: ticketId.toString(), publicCode: previous.public_code, replacedBy: credential.id.toString() } });
      }
      const updated = await tx.access_credentials.update({ where: { id: credential.id }, data: { ticket_id: ticketId, status: 'ACTIVO' } });
      await tx.credential_assignments.create({ data: { credential_id: updated.id, ticket_id: ticketId, user_id: ticket.beneficiary_user_id, assigned_by: actorUserId, previous_credential_id: previous?.id, reason: reason?.trim() || 'Asignación inicial' } });
      await recordAudit(tx, { ...audit, action: previous ? 'QR_REASIGNADO' : 'QR_ASIGNADO', entityId: updated.id, reason: reason?.trim() ?? null,
        metadata: { ticketId: ticketId.toString(), userId: ticket.beneficiary_user_id.toString(), publicCode: updated.public_code, previousCredentialId: previous?.id.toString() ?? null } });
      return { id: updated.id, publicCode: updated.public_code, ticketId, replaced: !!previous };
    }));
  }

  /** Invalida la manilla activa sin entregar otra (robo o deterioro); la entrada queda lista para una nueva asignación. */
  async invalidate(session: SessionUser, eventId: bigint, ticketId: bigint, reason: string) {
    const assignmentId = await this.assertWristbands(session, eventId);
    if (reason.trim().length < 3) throw new BadRequestException('Describe el motivo de invalidación.');
    return serialize(await this.prisma.$transaction(async tx => {
      await tx.$queryRaw`SELECT id FROM events WHERE id = ${eventId} FOR UPDATE`;
      await this.physicalTicket(tx, eventId, ticketId);
      const active = await tx.access_credentials.findFirst({ where: { ticket_id: ticketId, event_id: eventId, type: 'PHYSICAL', status: 'ACTIVO' } });
      if (!active) throw new ConflictException('La entrada no tiene una manilla activa.');
      await tx.access_credentials.update({ where: { id: active.id }, data: { status: 'INVALIDADO' } });
      await recordAudit(tx, { eventId, actorUserId: BigInt(session.user.id), actorAssignmentId: assignmentId, action: 'QR_INVALIDADO',
        entityType: 'ACCESS_CREDENTIAL', entityId: active.id, result: 'SUCCESS', reason: reason.trim(),
        metadata: { ticketId: ticketId.toString(), publicCode: active.public_code } });
      return { id: active.id, publicCode: active.public_code, status: 'INVALIDADO' };
    }));
  }

  private async physicalTicket(tx: Prisma.TransactionClient, eventId: bigint, ticketId: bigint) {
    const ticket = await tx.tickets.findFirst({ where: { id: ticketId, event_id: eventId, status: 'VALIDA', access_mode: 'PHYSICAL', beneficiary_user_id: { not: null }, orders: { status: 'APROBADA' } }, select: { id: true, beneficiary_user_id: true } });
    if (!ticket?.beneficiary_user_id) throw new NotFoundException('Entrada física aprobada y reclamada no encontrada.');
    return { id: ticket.id, beneficiary_user_id: ticket.beneficiary_user_id };
  }
}
