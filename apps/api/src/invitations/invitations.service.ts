import { BadRequestException, ConflictException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { createHash, randomBytes } from 'node:crypto';
import { PrismaService } from '../prisma/prisma.service';
import { MailService } from '../mail/mail.service';
import { serialize } from '../common/serialize';
import { recordAudit } from '../audit/audit.service';

type Tx = Prisma.TransactionClient;
export const hashInvitationToken = (token: string) => createHash('sha256').update(token).digest('hex');
const newToken = () => randomBytes(32).toString('hex');
const DAY = 86_400_000;
export const INVITATION_TTL = { TICKET: 30 * DAY, STAFF: 7 * DAY, HELPER: 7 * DAY } as const;

/** Roles que administración puede invitar como personal QPass. La clave de UI SUPERVISOR_* se traduce a rol + especialidad. */
const STAFF_ROLES: Record<string, { role: string; scope: string | null }> = {
  RECARGADOR: { role: 'RECARGADOR', scope: null },
  SUPERVISOR_ACCESOS: { role: 'SUPERVISOR', scope: 'ACCESOS' },
  SUPERVISOR_MANILLAS: { role: 'SUPERVISOR', scope: 'MANILLAS' },
  REFUND_OPERATOR: { role: 'REFUND_OPERATOR', scope: null },
  BUSINESS_USER: { role: 'BUSINESS_USER', scope: null },
};
const roleKey = (role: string | null, scope: string | null) => role === 'SUPERVISOR' ? `SUPERVISOR_${scope}` : role || '';

const invitationSelect = {
  id: true, kind: true, email: true, status: true, first_name: true, last_name: true, role: true, scope: true, expires_at: true, created_at: true, accepted_at: true,
  events: { select: { id: true, name: true, start_at: true, primary_color: true, accent_color: true, media_assets_events_logo_asset_idTomedia_assets: { select: { url: true } }, media_assets_events_banner_asset_idTomedia_assets: { select: { url: true } } } },
  businesses: { select: { id: true, name: true } }, stores: { select: { id: true, name: true } },
  tickets: { select: { id: true, beneficiary_name: true, ticket_types: { select: { name: true } }, orders: { select: { status: true, users: { select: { first_name: true, last_name: true } } } } } },
  inviter: { select: { first_name: true, last_name: true } },
} satisfies Prisma.invitationsSelect;

export type InviteInput = { firstName: string; lastName: string; email: string };

@Injectable()
export class InvitationsService {
  constructor(private readonly prisma: PrismaService, private readonly mail: MailService) {}
  private actor(session: any) { return BigInt(session.user.id); }

  /** Vista pública previa del enlace: qué se acepta, para qué evento y si el correo ya tiene cuenta. No consume el token. */
  async preview(token: string) {
    if (!/^[a-f0-9]{64}$/i.test(token)) throw new BadRequestException('El enlace de invitación no es válido.');
    const row = await this.prisma.invitations.findUnique({ where: { token: hashInvitationToken(token) }, select: invitationSelect });
    if (!row) throw new NotFoundException('La invitación no existe o fue reemplazada por un envío más reciente.');
    const state = row.status !== 'PENDIENTE' ? row.status : row.expires_at <= new Date() ? 'EXPIRADA' : 'PENDIENTE';
    const account = await this.prisma.users.findFirst({ where: { email: { equals: row.email, mode: 'insensitive' } }, select: { id: true } });
    return serialize({
      kind: row.kind, state, email: row.email, firstName: row.first_name ?? row.tickets?.beneficiary_name?.split(' ')[0] ?? '', lastName: row.last_name ?? row.tickets?.beneficiary_name?.split(' ').slice(1).join(' ') ?? '',
      roleKey: roleKey(row.role, row.scope), event: row.events, business: row.businesses, store: row.stores,
      ticketType: row.tickets?.ticket_types.name ?? null, orderApproved: row.tickets?.orders.status === 'APROBADA',
      invitedBy: row.kind === 'TICKET' ? row.tickets?.orders.users && `${row.tickets.orders.users.first_name} ${row.tickets.orders.users.last_name}` : row.inviter && `${row.inviter.first_name} ${row.inviter.last_name}`,
      expiresAt: row.expires_at, accountExists: !!account, photoRequired: row.kind !== 'STAFF',
    });
  }

  /** Validación previa al registro (sin bloquear). El consumo definitivo ocurre dentro de la transacción de alta. */
  async forRegistration(token: string, email: string) {
    const row = await this.prisma.invitations.findUnique({ where: { token: hashInvitationToken(token) }, select: { id: true, kind: true, email: true, status: true, expires_at: true } });
    if (!row || row.email.toLowerCase() !== email.toLowerCase() || row.status !== 'PENDIENTE' || row.expires_at <= new Date()) throw new BadRequestException('La invitación no es válida para este correo, ya se usó o venció.');
    return row;
  }

  /**
   * Consume la invitación una sola vez (UPDATE condicional sobre PENDIENTE y vigencia) y aplica su efecto:
   * vincular entradas, asignar rol de personal o integrar al negocio como ayudante.
   */
  async consume(tx: Tx, invitationId: bigint, userId: bigint, email: string) {
    const used = await tx.invitations.updateMany({ where: { id: invitationId, status: 'PENDIENTE', expires_at: { gt: new Date() }, email: { equals: email, mode: 'insensitive' } }, data: { status: 'ACEPTADA', accepted_user_id: userId, accepted_at: new Date() } });
    if (used.count !== 1) throw new ConflictException('La invitación ya fue utilizada o venció.');
    const row = await tx.invitations.findUniqueOrThrow({ where: { id: invitationId } });
    if (row.kind === 'TICKET') {
      // Todas las entradas pendientes dirigidas a este correo pertenecen a la misma persona.
      const pending = await tx.invitations.findMany({ where: { kind: 'TICKET', email: { equals: email, mode: 'insensitive' }, OR: [{ id: invitationId }, { status: 'PENDIENTE', expires_at: { gt: new Date() } }] }, select: { id: true, ticket_id: true } });
      const ticketIds = pending.map(i => i.ticket_id).filter((id): id is bigint => id !== null);
      const linked = await tx.tickets.updateMany({ where: { id: { in: ticketIds }, beneficiary_user_id: null, beneficiary_email: { equals: email, mode: 'insensitive' } }, data: { beneficiary_user_id: userId, updated_at: new Date() } });
      await tx.invitations.updateMany({ where: { id: { in: pending.map(i => i.id) }, status: 'PENDIENTE' }, data: { status: 'ACEPTADA', accepted_user_id: userId, accepted_at: new Date() } });
      return { kind: 'TICKET', linked: linked.count };
    }
    if (row.kind === 'STAFF') {
      if (row.role === 'BUSINESS_USER') {
        const member = await tx.business_memberships.findUnique({ where: { business_id_user_id: { business_id: row.business_id!, user_id: userId } }, select: { role: true } });
        if (member && member.role !== 'BUSINESS_USER') throw new ConflictException('Esta cuenta es ayudante del negocio; no puede ser su representante.');
        if (!member) await tx.business_memberships.create({ data: { business_id: row.business_id!, user_id: userId, role: 'BUSINESS_USER' } });
      }
      const exists = await tx.event_assignments.findFirst({ where: { user_id: userId, event_id: row.event_id!, role: row.role!, scope: row.scope, status: 'ACTIVA' }, select: { id: true } });
      if (!exists) await tx.event_assignments.create({ data: { user_id: userId, event_id: row.event_id!, role: row.role!, scope: row.scope } });
      if (row.invited_by) await recordAudit(tx, { eventId: row.event_id, actorUserId: userId, action: 'INVITACION_PERSONAL_ACEPTADA', entityType: 'INVITATION', entityId: row.id, result: 'SUCCESS', metadata: { role: row.role, scope: row.scope } });
      return { kind: 'STAFF' };
    }
    const membership = await tx.business_memberships.findUnique({ where: { business_id_user_id: { business_id: row.business_id!, user_id: userId } }, select: { role: true } });
    if (membership && membership.role !== 'HELPER') throw new ConflictException('Esta cuenta ya administra el negocio; no puede ser su ayudante.');
    if (!membership) await tx.business_memberships.create({ data: { business_id: row.business_id!, user_id: userId, role: 'HELPER' } });
    const role = await tx.event_assignments.findFirst({ where: { user_id: userId, event_id: row.event_id!, role: 'HELPER', status: 'ACTIVA' }, select: { id: true } });
    if (!role) await tx.event_assignments.create({ data: { user_id: userId, event_id: row.event_id!, role: 'HELPER' } });
    const active = await tx.helper_assignments.findFirst({ where: { user_id: userId, event_id: row.event_id!, status: 'ACTIVA' }, select: { id: true } });
    if (!active && row.store_id) await tx.helper_assignments.create({ data: { user_id: userId, event_id: row.event_id!, store_id: row.store_id } });
    await recordAudit(tx, { eventId: row.event_id, actorUserId: userId, action: 'INVITACION_AYUDANTE_ACEPTADA', entityType: 'INVITATION', entityId: row.id, result: 'SUCCESS', metadata: { businessId: row.business_id?.toString(), storeId: row.store_id?.toString() } });
    return { kind: 'HELPER' };
  }

  /** Aceptación con sesión iniciada: el correo de la cuenta debe ser el invitado. Bloquea la fila contra doble consumo. */
  async accept(session: any, token: string) {
    if (!/^[a-f0-9]{64}$/i.test(token)) throw new BadRequestException('El enlace de invitación no es válido.');
    return this.prisma.$transaction(async tx => {
      const row = await tx.invitations.findUnique({ where: { token: hashInvitationToken(token) }, select: { id: true, email: true, kind: true } });
      if (!row) throw new NotFoundException('La invitación no existe o fue reemplazada.');
      await tx.$queryRaw`SELECT id FROM invitations WHERE id = ${row.id} FOR UPDATE`;
      if (row.email.toLowerCase() !== String(session.user.email).toLowerCase()) throw new ForbiddenException('Esta invitación fue enviada a otro correo. Inicia sesión con esa cuenta.');
      if (session.user.globalRole === 'ADMIN') throw new ForbiddenException('Las cuentas administradoras no aceptan invitaciones.');
      const result = await this.consume(tx, row.id, BigInt(session.user.id), row.email);
      return { ...result, message: result.kind === 'TICKET' ? 'Entradas vinculadas a tu cuenta.' : result.kind === 'STAFF' ? 'Ya formas parte del personal del evento.' : 'Ya eres ayudante del negocio.' };
    });
  }

  private async createInvitation(tx: Tx, data: Omit<Prisma.invitationsUncheckedCreateInput, 'token' | 'expires_at'> & { kind: 'STAFF' | 'HELPER' }) {
    const token = newToken();
    // Una invitación vigente por persona y destino: reenviar reemplaza el enlace anterior.
    await tx.invitations.updateMany({ where: { kind: data.kind, email: { equals: data.email, mode: 'insensitive' }, event_id: data.event_id, role: data.role, scope: data.scope ?? null, business_id: data.business_id ?? null, status: 'PENDIENTE' }, data: { status: 'REVOCADA' } });
    const row = await tx.invitations.create({ data: { ...data, token: hashInvitationToken(token), expires_at: new Date(Date.now() + INVITATION_TTL[data.kind]) }, select: invitationSelect });
    return { row, token };
  }

  private normalize(input: InviteInput) {
    const email = input.email.trim().toLowerCase();
    const firstName = input.firstName.trim(), lastName = input.lastName.trim();
    if (!firstName || !lastName) throw new BadRequestException('Indica nombre y apellido.');
    return { email, firstName, lastName };
  }

  async inviteStaff(session: any, input: InviteInput & { roleKey: string; eventId: bigint; businessId?: bigint }) {
    if (session?.user?.globalRole !== 'ADMIN') throw new ForbiddenException('Solo administración invita personal QPass.');
    const target = STAFF_ROLES[input.roleKey];
    if (!target) throw new BadRequestException('Rol de personal inválido.');
    if ((target.role === 'BUSINESS_USER') !== !!input.businessId) throw new BadRequestException(target.role === 'BUSINESS_USER' ? 'Elige el negocio que representará.' : 'El negocio solo aplica al representante de negocio.');
    const { email, firstName, lastName } = this.normalize(input);
    const { row, token } = await this.prisma.$transaction(async tx => {
      const event = await tx.events.findUnique({ where: { id: input.eventId }, select: { id: true, status: true } });
      if (!event || ['FINALIZADO', 'CANCELADO'].includes(event.status)) throw new BadRequestException('Elige un evento programado o activo.');
      if (input.businessId && !await tx.event_businesses.findUnique({ where: { event_id_business_id: { event_id: input.eventId, business_id: input.businessId } } })) throw new BadRequestException('El negocio no participa en este evento.');
      const account = await tx.users.findFirst({ where: { email: { equals: email, mode: 'insensitive' } }, select: { global_role: true, id: true } });
      if (account?.global_role === 'ADMIN') throw new ConflictException('Ese correo pertenece a una cuenta administradora.');
      if (account && await tx.event_assignments.findFirst({ where: { user_id: account.id, event_id: input.eventId, role: target.role, scope: target.scope, status: 'ACTIVA' }, select: { id: true } })) throw new ConflictException('Esa persona ya tiene este rol en el evento.');
      const created = await this.createInvitation(tx, { kind: 'STAFF', email, first_name: firstName, last_name: lastName, role: target.role, scope: target.scope, event_id: input.eventId, business_id: input.businessId ?? null, invited_by: this.actor(session) });
      await recordAudit(tx, { eventId: input.eventId, actorUserId: this.actor(session), action: 'INVITACION_PERSONAL', entityType: 'INVITATION', entityId: created.row.id, result: 'SUCCESS', metadata: { email, role: input.roleKey } });
      return created;
    });
    const emailSent = await this.mail.sendSafely('invitación de personal', () => this.mail.sendStaffInvitation(email, { name: firstName, roleKey: input.roleKey, eventName: row.events!.name, token }));
    return serialize({ invitation: row, emailSent, mail: this.mail.status() });
  }

  private async assertBusinessUser(session: any, eventId: bigint, businessId: bigint, tx: Tx | PrismaService = this.prisma) {
    const now = new Date();
    const role = await tx.event_assignments.findFirst({ where: { event_id: eventId, user_id: this.actor(session), role: 'BUSINESS_USER', status: 'ACTIVA', start_date: { lte: now }, OR: [{ end_date: null }, { end_date: { gt: now } }] }, select: { id: true } });
    const link = await tx.event_businesses.findFirst({ where: { event_id: eventId, business_id: businessId, businesses: { business_memberships: { some: { user_id: this.actor(session), role: 'BUSINESS_USER' } } } }, select: { id: true } });
    if (!role || !link) throw new ForbiddenException('No perteneces a este negocio del evento.');
  }

  async inviteHelper(session: any, eventId: bigint, businessId: bigint, input: InviteInput & { storeId: bigint }) {
    const { email, firstName, lastName } = this.normalize(input);
    const { row, token } = await this.prisma.$transaction(async tx => {
      await this.assertBusinessUser(session, eventId, businessId, tx);
      const store = await tx.event_stores.findFirst({ where: { event_id: eventId, store_id: input.storeId, is_active: true, stores: { business_id: businessId } }, select: { id: true } });
      if (!store) throw new BadRequestException('Elige una tienda activa de tu negocio en este evento.');
      const account = await tx.users.findFirst({ where: { email: { equals: email, mode: 'insensitive' } }, select: { id: true, global_role: true } });
      if (account?.global_role === 'ADMIN') throw new ConflictException('Ese correo pertenece a una cuenta administradora.');
      if (account?.id === this.actor(session)) throw new ConflictException('No puedes invitarte como ayudante.');
      const created = await this.createInvitation(tx, { kind: 'HELPER', email, first_name: firstName, last_name: lastName, role: 'HELPER', event_id: eventId, business_id: businessId, store_id: input.storeId, invited_by: this.actor(session) });
      await recordAudit(tx, { eventId, actorUserId: this.actor(session), action: 'INVITACION_AYUDANTE', entityType: 'INVITATION', entityId: created.row.id, result: 'SUCCESS', metadata: { email, storeId: input.storeId.toString() } });
      return created;
    });
    const emailSent = await this.mail.sendSafely('invitación de ayudante', () => this.mail.sendHelperInvitation(email, { name: firstName, businessName: row.businesses!.name, storeName: row.stores!.name, eventName: row.events!.name, token }));
    return serialize({ invitation: row, emailSent, mail: this.mail.status() });
  }

  async listStaff(session: any, eventId?: bigint) {
    if (session?.user?.globalRole !== 'ADMIN') throw new ForbiddenException('Solo administración consulta invitaciones de personal.');
    const rows = await this.prisma.invitations.findMany({ where: { kind: 'STAFF', ...(eventId ? { event_id: eventId } : {}) }, select: invitationSelect, orderBy: { id: 'desc' }, take: 200 });
    return serialize(rows.map(row => ({ ...row, roleKey: roleKey(row.role, row.scope), state: row.status === 'PENDIENTE' && row.expires_at <= new Date() ? 'EXPIRADA' : row.status })));
  }

  async listHelpers(session: any, eventId: bigint, businessId: bigint) {
    await this.assertBusinessUser(session, eventId, businessId);
    const rows = await this.prisma.invitations.findMany({ where: { kind: 'HELPER', event_id: eventId, business_id: businessId }, select: invitationSelect, orderBy: { id: 'desc' }, take: 100 });
    return serialize(rows.map(row => ({ ...row, state: row.status === 'PENDIENTE' && row.expires_at <= new Date() ? 'EXPIRADA' : row.status })));
  }

  private async manageable(session: any, invitationId: bigint, tx: Tx) {
    const row = await tx.invitations.findUnique({ where: { id: invitationId }, select: { id: true, kind: true, event_id: true, business_id: true, status: true } });
    if (!row || row.kind === 'TICKET') throw new NotFoundException('Invitación no encontrada.');
    if (row.kind === 'STAFF' && session?.user?.globalRole !== 'ADMIN') throw new ForbiddenException('Solo administración gestiona invitaciones de personal.');
    if (row.kind === 'HELPER') await this.assertBusinessUser(session, row.event_id!, row.business_id!, tx);
    return row;
  }

  /** Reenvío: genera un token nuevo (el anterior deja de servir) y renueva la vigencia. */
  async resend(session: any, invitationId: bigint) {
    const token = newToken();
    const row = await this.prisma.$transaction(async tx => {
      const current = await this.manageable(session, invitationId, tx);
      if (current.status === 'ACEPTADA') throw new ConflictException('La invitación ya fue aceptada.');
      return tx.invitations.update({ where: { id: invitationId }, data: { token: hashInvitationToken(token), status: 'PENDIENTE', expires_at: new Date(Date.now() + INVITATION_TTL[current.kind as 'STAFF' | 'HELPER']) }, select: { ...invitationSelect, role: true, scope: true } });
    });
    const name = row.first_name || 'equipo';
    const emailSent = await this.mail.sendSafely('reenvío de invitación', () => row.kind === 'STAFF'
      ? this.mail.sendStaffInvitation(row.email, { name, roleKey: roleKey(row.role, row.scope), eventName: row.events!.name, token })
      : this.mail.sendHelperInvitation(row.email, { name, businessName: row.businesses!.name, storeName: row.stores?.name ?? '', eventName: row.events!.name, token }));
    return { emailSent, mail: this.mail.status() };
  }

  async revoke(session: any, invitationId: bigint) {
    return this.prisma.$transaction(async tx => {
      await this.manageable(session, invitationId, tx);
      const changed = await tx.invitations.updateMany({ where: { id: invitationId, status: 'PENDIENTE' }, data: { status: 'REVOCADA' } });
      if (!changed.count) throw new ConflictException('Solo se revocan invitaciones pendientes.');
      return { message: 'Invitación revocada. El enlace dejó de funcionar.' };
    });
  }

  /** Nueva invitación de entrada (o rotación del token) para un ticket sin titular. Devuelve el token en claro solo para el correo. */
  async ticketInvitation(tx: Tx, ticket: { id: bigint; event_id: bigint; beneficiary_email: string }) {
    const token = newToken();
    await tx.invitations.updateMany({ where: { ticket_id: ticket.id, status: 'PENDIENTE' }, data: { status: 'EXPIRADA' } });
    await tx.invitations.create({ data: { kind: 'TICKET', ticket_id: ticket.id, event_id: ticket.event_id, email: ticket.beneficiary_email, token: hashInvitationToken(token), expires_at: new Date(Date.now() + INVITATION_TTL.TICKET) } });
    return token;
  }
}
