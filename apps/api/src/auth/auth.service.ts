import { BadRequestException, ConflictException, Injectable, Logger, UnauthorizedException } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { Prisma } from '@prisma/client';
import * as argon2 from 'argon2';
import { createHash, randomBytes, randomUUID } from 'node:crypto';
import { PrismaService } from '../prisma/prisma.service';
import { StorageService, StoredAsset } from '../storage/storage.service';
import { MailService } from '../mail/mail.service';
import { ForgotPasswordDto, LoginDto, RegisterDto, ResetPasswordDto } from './auth.dto';
import { serialize } from '../common/serialize';
import { capabilitiesFor } from '../common/account-capabilities';
import { assertDocumentAvailable, normalizeDocument } from '../common/identity';
import { assertProfilePhoto } from '../storage/image-meta';
import { InvitationsService } from '../invitations/invitations.service';
import { describeWindow, effectiveEventStatus, operationWindows, windowDaySelect, windowStatus } from '../common/operation-window';

const DAY_MS = 86_400_000;
/** Cuánto tiempo después del evento sigue visible una asignación: operadores, 7 días (cierres); negocio y organización, 90 (liquidaciones). */
const visibleAfterEnd = (role: string) => (['BUSINESS_USER', 'ORGANIZER'].includes(role) ? 90 : 7) * DAY_MS;

// Función y no constante: el filtro de vigencia debe evaluarse con la hora de cada petición, no la del arranque.
const sessionSelect = (now: Date) => ({
  id: true, first_name: true, last_name: true, email: true, document_number: true, phone: true,
  status: true, global_role: true, profile_photo_asset_id: true,
  media_assets_users_profile_photo_asset_idTomedia_assets: { select: { id: true, url: true, mime_type: true } },
  event_assignments: {
    where: { status: 'ACTIVA', start_date: { lte: now }, OR: [{ end_date: null }, { end_date: { gt: now } }] },
    select: { id: true, role: true, scope: true, status: true, start_date: true, end_date: true, can_pay_settlements: true, active_from: true, active_until: true,
      event_assignment_days: { select: { event_day_id: true } },
      events: { select: { id: true, name: true, start_at: true, end_at: true, location: true, venue_name: true, status: true, access_mode: true, primary_color: true, accent_color: true, media_assets_events_banner_asset_idTomedia_assets: { select: { url: true } }, media_assets_events_logo_asset_idTomedia_assets: { select: { url: true } }, event_days: { select: windowDaySelect, orderBy: { start_at: 'asc' as const } } } } },
    orderBy: { start_date: 'desc' as const },
  },
} satisfies Prisma.usersSelect);

@Injectable()
export class AuthService {
  private readonly logger = new Logger(AuthService.name);
  constructor(private readonly prisma: PrismaService, private readonly jwt: JwtService,
    private readonly storage: StorageService, private readonly mail: MailService, private readonly invitations: InvitationsService) {}

  /**
   * Registro público o por invitación. CI obligatorio y normalizado; fotografía obligatoria salvo personal QPass
   * invitado (recomendada). Con invitación, la cuenta y el consumo del token ocurren en la misma transacción.
   */
  async register(dto: RegisterDto, file?: Express.Multer.File) {
    if (!dto.termsAccepted) throw new BadRequestException('Debes aceptar los términos y condiciones.');
    if (dto.password !== dto.confirmPassword) throw new BadRequestException('Las contraseñas no coinciden.');
    const email = dto.email.trim().toLowerCase();
    const invitation = dto.inviteToken ? await this.invitations.forRegistration(dto.inviteToken, email) : null;
    const photoRequired = invitation?.kind !== 'STAFF';
    if (photoRequired && !file) throw new BadRequestException('La fotografía de perfil es obligatoria.');
    if (file) assertProfilePhoto(file);
    const document = normalizeDocument(dto.documentNumber);
    if (await this.prisma.users.findFirst({ where: { email: { equals: email, mode: 'insensitive' } }, select: { id: true } })) throw new ConflictException('Ya existe una cuenta con ese correo.');
    await assertDocumentAvailable(this.prisma, document);
    const passwordHash = await argon2.hash(dto.password, { type: argon2.argon2id });
    const uploaded = file ? await this.storage.uploadProfile(file) : null;
    try {
      const user = await this.prisma.$transaction(async tx => {
        // Serializa altas con el mismo CI para que dos registros simultáneos no lo dupliquen.
        await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${'ci:' + document.replace(/[^A-Z0-9]/g, '')}))`;
        await assertDocumentAvailable(tx, document);
        const asset = uploaded ? await this.createAsset(tx, uploaded, null) : null;
        const created = await tx.users.create({ data: {
          keycloak_id: randomUUID(), password_hash: passwordHash,
          global_role: 'USER', first_name: dto.firstName.trim(), last_name: dto.lastName.trim(),
          email, document_number: document, phone: dto.phone.trim(), profile_photo_asset_id: asset?.id ?? null,
          status: 'ACTIVE', terms_accepted_at: new Date(),
        }, select: { id: true } });
        if (asset) {
          await tx.media_assets.update({ where: { id: asset.id }, data: { uploaded_by: created.id } });
          await tx.profile_photo_changes.create({ data: { user_id: created.id, new_asset_id: asset.id, actor_user_id: created.id, mode: 'INITIAL', reason: 'Registro de cuenta' } });
        }
        if (invitation) await this.invitations.consume(tx, invitation.id, created.id, email);
        return created;
      });
      return { session: await this.buildSession(user.id), token: await this.jwt.signAsync({ sub: user.id.toString() }) };
    } catch (error) {
      if (uploaded) await this.storage.remove(uploaded.publicId).catch(() => undefined);
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') throw new ConflictException('El correo o CI ya está registrado.');
      throw error;
    }
  }

  private createAsset(tx: Prisma.TransactionClient, asset: StoredAsset, uploadedBy: bigint | null) {
    return tx.media_assets.create({ data: { provider: asset.provider, public_id: asset.publicId, url: asset.secureUrl,
      mime_type: asset.mimeType, size_bytes: BigInt(asset.bytes), original_filename: asset.originalFilename,
      width: asset.width, height: asset.height, resource_type: 'image', uploaded_by: uploadedBy } });
  }

  async login(dto: LoginDto) {
    const user = await this.prisma.users.findFirst({ where: { email: { equals: dto.email.trim().toLowerCase(), mode: 'insensitive' } } });
    if (!user?.password_hash || !(await argon2.verify(user.password_hash, dto.password))) throw new UnauthorizedException('Correo o contraseña incorrectos.');
    if (user.status !== 'ACTIVE') throw new UnauthorizedException('La cuenta no está activa.');
    await this.prisma.users.update({ where: { id: user.id }, data: { last_login_at: new Date() } });
    return { session: await this.buildSession(user.id), token: await this.jwt.signAsync({ sub: user.id.toString() }) };
  }

  /**
   * Sesión con el estado operativo de cada asignación (ACTIVE en horario, UPCOMING próxima, ENDED terminada, ALWAYS sin ventana).
   * Selección del evento de trabajo:
   * - Una sola asignación en horario → se entra directo a ese contexto.
   * - Varias en horario → selector.
   * - Ninguna en horario → si hay una sola asignación, se muestra en contexto (con «próxima asignación»); si hay varias, selector.
   * - Una selección guardada cede ante la única asignación en horario (dos eventos el mismo día).
   */
  async buildSession(userId: bigint, assignmentId?: string) {
    const now = new Date();
    const user = await this.prisma.users.findUnique({ where: { id: userId }, select: sessionSelect(now) });
    if (!user || user.status !== 'ACTIVE') throw new UnauthorizedException('Sesión inválida.');
    const openCash = new Set((await this.prisma.cash_sessions.findMany({ where: { operator_user_id: userId, status: 'OPEN' }, select: { event_id: true } })).map(row => row.event_id.toString()));
    const assignments = user.event_assignments
      .filter(a => +a.events.end_at > +now - visibleAfterEnd(a.role) || openCash.has(a.events.id.toString()))
      .map(({ event_assignment_days, active_from, active_until, events: { event_days, ...event }, ...assignment }) => {
        const status = windowStatus(operationWindows({ role: assignment.role, scope: assignment.scope, active_from, active_until, event_assignment_days }, event_days), now);
        return { ...assignment, active_from, active_until, coverage: { dayIds: event_assignment_days.map(d => d.event_day_id), custom: !!(active_from || active_until) },
          events: { ...event, status: effectiveEventStatus(event, now), days: event_days.filter(d => d.status === 'ACTIVO').length },
          operation: describeWindow(status), openCash: openCash.has(event.id.toString()) };
      })
      .sort((a, b) => +a.events.start_at - +b.events.start_at);
    const inHours = assignments.filter(a => a.operation.state === 'ACTIVE');
    const workable = (a: (typeof assignments)[number]) => a.operation.state === 'ACTIVE' || a.operation.state === 'ALWAYS';
    let currentAssignment = assignmentId ? assignments.find(a => a.id.toString() === assignmentId) ?? null : null;
    if (currentAssignment && !workable(currentAssignment) && inHours.length === 1) currentAssignment = inHours[0];
    if (!currentAssignment) currentAssignment = inHours.length === 1 ? inHours[0] : !inHours.length && assignments.length === 1 ? assignments[0] : null;
    const route = this.routeFor(user.global_role, currentAssignment?.role, currentAssignment?.scope);
    const capabilities = capabilitiesFor(user.global_role, user.event_assignments);
    return serialize({ user: { id: user.id, firstName: user.first_name, lastName: user.last_name, email: user.email,
      documentNumber: user.document_number, phone: user.phone, status: user.status, globalRole: user.global_role,
      photo: user.media_assets_users_profile_photo_asset_idTomedia_assets },
      // Perfil incompleto (cuentas anteriores al CI obligatorio): la UI pide completarlo antes de operaciones sensibles.
      profile: { documentMissing: !user.document_number, photoMissing: !user.profile_photo_asset_id, photoRequired: capabilities.attendeeModules },
      assignments, currentAssignment, requiresEventSelection: assignments.length > 1 && !currentAssignment, serverTime: now,
      homeRoute: route, capabilities });
  }

  private routeFor(globalRole: string, role?: string, scope?: string | null) {
    if (globalRole === 'ADMIN') return '/admin';
    if (!role) return '/app';
    if (role === 'ORGANIZER') return '/organizer';
    if (role === 'SUPERVISOR') return scope === 'MANILLAS' ? '/supervisor/wristbands' : '/supervisor/access';
    return ({ RECARGADOR: '/recharger', BUSINESS_USER: '/business', HELPER: '/helper', REFUND_OPERATOR: '/refunds' } as Record<string,string>)[role] || '/app';
  }

  /** Respuesta idéntica exista o no la cuenta; un fallo del proveedor de correo tampoco revela si el correo existe. */
  async forgotPassword(dto: ForgotPasswordDto) {
    const user = await this.prisma.users.findFirst({ where: { email: { equals: dto.email.trim().toLowerCase(), mode: 'insensitive' }, status: 'ACTIVE' } });
    if (user) {
      const token = randomBytes(32).toString('hex');
      await this.prisma.password_reset_tokens.create({ data: { user_id: user.id, token_hash: this.hashToken(token), expires_at: new Date(Date.now() + 30 * 60_000) } });
      await this.mail.sendSafely('recuperación de contraseña', () => this.mail.sendPasswordReset(user.email, token));
    }
    return { message: 'Si el correo está registrado, recibirás un enlace de recuperación.' };
  }

  async resetPassword(dto: ResetPasswordDto) {
    if (dto.password !== dto.confirmPassword) throw new BadRequestException('Las contraseñas no coinciden.');
    const record = await this.prisma.password_reset_tokens.findUnique({ where: { token_hash: this.hashToken(dto.token) } });
    if (!record) throw new BadRequestException('El enlace de recuperación no es válido.');
    if (record.used_at) throw new BadRequestException('Este enlace ya fue utilizado.');
    if (record.expires_at <= new Date()) throw new BadRequestException('El enlace de recuperación venció.');
    const passwordHash = await argon2.hash(dto.password, { type: argon2.argon2id });
    await this.prisma.$transaction(async tx => {
      const consumed = await tx.password_reset_tokens.updateMany({
        where: { id: record.id, token_hash: this.hashToken(dto.token), used_at: null, expires_at: { gt: new Date() } },
        data: { used_at: new Date() },
      });
      if (consumed.count !== 1) throw new BadRequestException('El enlace de recuperación ya fue utilizado o venció.');
      await tx.users.update({ where: { id: record.user_id }, data: { password_hash: passwordHash } });
      // Un enlace usado invalida los demás pendientes del mismo usuario.
      await tx.password_reset_tokens.updateMany({ where: { user_id: record.user_id, used_at: null }, data: { used_at: new Date() } });
    });
    return { message: 'Contraseña actualizada correctamente.' };
  }
  private hashToken(token: string) { return createHash('sha256').update(token).digest('hex'); }

  /** Compatibilidad con el flujo de Sprint 2 (`/auth/invitations/claim`): delega en el módulo de invitaciones. */
  claimInvitation(session: any, token: string) { return this.invitations.accept(session, token); }
}
