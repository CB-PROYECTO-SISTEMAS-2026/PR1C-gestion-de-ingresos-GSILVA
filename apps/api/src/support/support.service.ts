import { BadRequestException, ConflictException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { MailService } from '../mail/mail.service';
import { serialize } from '../common/serialize';
import { recordAudit } from '../audit/audit.service';
import { CreateSupportDto, UpdateSupportDto } from './support.dto';

export const SUPPORT_CATEGORIES = ['TICKET', 'WALLET', 'PAYMENT', 'ACCESS', 'PURCHASE', 'PHOTO', 'SETTLEMENT', 'OTHER'];
export const SUPPORT_STATUSES = ['OPEN', 'IN_REVIEW', 'RESOLVED', 'CLOSED'];
const statusLabel: Record<string, string> = { OPEN: 'Abierto', IN_REVIEW: 'En revisión', RESOLVED: 'Resuelto', CLOSED: 'Cerrado' };
const PHOTO_WINDOW_HOURS = 24;

@Injectable()
export class SupportService {
  constructor(private readonly prisma: PrismaService, private readonly mail: MailService) {}
  private actor(session: any) { return BigInt(session.user.id); }
  private admin(session: any) { if (session.user.globalRole !== 'ADMIN') throw new ForbiddenException('Solo administración puede gestionar soporte.'); }

  async create(session: any, dto: CreateSupportDto) {
    const eventId = dto.eventId ? BigInt(dto.eventId) : null;
    if (eventId && !await this.prisma.events.findUnique({ where: { id: eventId }, select: { id: true } })) throw new BadRequestException('Evento inexistente.');
    const rows = await this.prisma.$queryRaw<{ id: bigint }[]>`SELECT nextval(pg_get_serial_sequence('support_tickets', 'id')) AS id`;
    const id = rows[0].id;
    return serialize(await this.prisma.support_tickets.create({ data: { id, code: `SUP-${id.toString().padStart(6, '0')}`, user_id: this.actor(session), event_id: eventId, category: dto.category, subject: dto.subject.trim(), description: dto.description.trim() } }));
  }

  async mine(session: any) {
    return serialize(await this.prisma.support_tickets.findMany({ where: { user_id: this.actor(session) }, include: { events: { select: { id: true, name: true } } }, orderBy: { created_at: 'desc' }, take: 100 }));
  }

  /** Eventos que el usuario puede citar en un caso: los de sus entradas y los de sus asignaciones. */
  async myEvents(session: any) {
    const userId = this.actor(session);
    return serialize(await this.prisma.events.findMany({ where: { OR: [{ tickets: { some: { beneficiary_user_id: userId } } }, { orders: { some: { buyer_user_id: userId } } }, { event_assignments: { some: { user_id: userId } } }] }, select: { id: true, name: true, start_at: true }, orderBy: { start_at: 'desc' }, take: 50 }));
  }

  async one(session: any, id: bigint) {
    const row = await this.prisma.support_tickets.findUnique({ where: { id }, include: { events: { select: { id: true, name: true } } } });
    if (!row) throw new NotFoundException('Caso no encontrado.');
    if (session.user.globalRole !== 'ADMIN' && row.user_id !== this.actor(session)) throw new ForbiddenException('No puedes ver este caso.');
    return serialize(row);
  }

  async list(session: any, status?: string, category?: string, eventId?: bigint) {
    this.admin(session);
    if (status && !SUPPORT_STATUSES.includes(status)) throw new BadRequestException('Estado inválido.');
    if (category && !SUPPORT_CATEGORIES.includes(category)) throw new BadRequestException('Categoría inválida.');
    return serialize(await this.prisma.support_tickets.findMany({ where: { ...(status ? { status } : {}), ...(category ? { category } : {}), ...(eventId ? { event_id: eventId } : {}) }, include: { users: { select: { id: true, first_name: true, last_name: true, email: true, photo_change_allowed_until: true } }, events: { select: { id: true, name: true } }, wallet_transactions: { select: { id: true, type: true, amount: true, created_at: true } } }, orderBy: [{ status: 'asc' }, { created_at: 'desc' }], take: 200 }));
  }

  async update(session: any, id: bigint, dto: UpdateSupportDto) {
    this.admin(session);
    const row = await this.prisma.support_tickets.findUnique({ where: { id }, select: { id: true, resolved_at: true, status: true, code: true, subject: true, event_id: true, users: { select: { email: true, first_name: true } } } });
    if (!row) throw new NotFoundException('Caso no encontrado.');
    const resolved = ['RESOLVED', 'CLOSED'].includes(dto.status);
    const updated = await this.prisma.$transaction(async tx => {
      const saved = await tx.support_tickets.update({ where: { id }, data: { status: dto.status, admin_note: dto.adminNote?.trim(), resolved_by: resolved ? this.actor(session) : null, resolved_at: resolved ? row.resolved_at ?? new Date() : null, updated_at: new Date() } });
      if (row.status !== dto.status) await recordAudit(tx, { eventId: row.event_id, actorUserId: this.actor(session), action: 'SOPORTE_ESTADO', entityType: 'SUPPORT_TICKET', entityId: id, result: 'SUCCESS', reason: dto.adminNote?.trim() || null, metadata: { from: row.status, to: dto.status } });
      return saved;
    });
    if (row.status !== dto.status) await this.mail.sendSafely('actualización de soporte', () => this.mail.sendSupportUpdate(row.users.email, { name: row.users.first_name, code: row.code, subject: row.subject, status: statusLabel[dto.status] ?? dto.status, note: dto.adminNote?.trim() }));
    return serialize(updated);
  }

  /**
   * Autoriza un único cambio de fotografía durante el bloqueo previo al evento. Queda auditado y vinculado al caso;
   * el cambio en sí registra foto anterior, nueva, actor y fecha en `profile_photo_changes`.
   */
  async authorizePhotoChange(session: any, id: bigint, reason: string) {
    this.admin(session);
    if ((reason?.trim().length ?? 0) < 5) throw new BadRequestException('Indica el motivo de la autorización.');
    return serialize(await this.prisma.$transaction(async tx => {
      const ticket = await tx.support_tickets.findUnique({ where: { id }, select: { id: true, user_id: true, category: true, status: true, event_id: true, code: true } });
      if (!ticket) throw new NotFoundException('Caso no encontrado.');
      if (ticket.category !== 'PHOTO') throw new ConflictException('Solo los casos de tipo Fotografía pueden autorizar un cambio de foto.');
      if (ticket.status === 'CLOSED') throw new ConflictException('El caso está cerrado.');
      const until = new Date(Date.now() + PHOTO_WINDOW_HOURS * 3_600_000);
      await tx.users.update({ where: { id: ticket.user_id }, data: { photo_change_allowed_until: until, photo_change_ticket_id: ticket.id } });
      await tx.support_tickets.update({ where: { id }, data: { status: 'IN_REVIEW', admin_note: `Cambio de fotografía autorizado durante ${PHOTO_WINDOW_HOURS} h. ${reason.trim()}`, updated_at: new Date() } });
      await recordAudit(tx, { eventId: ticket.event_id, actorUserId: this.actor(session), action: 'FOTO_CAMBIO_AUTORIZADO', entityType: 'USER', entityId: ticket.user_id, result: 'SUCCESS', reason: reason.trim(), metadata: { supportCode: ticket.code, until: until.toISOString() } });
      return { allowedUntil: until };
    }));
  }
}
