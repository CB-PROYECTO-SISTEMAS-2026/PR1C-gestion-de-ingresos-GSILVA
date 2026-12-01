import { BadRequestException, ConflictException, Injectable, UnauthorizedException } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { Prisma } from '@prisma/client';
import * as argon2 from 'argon2';
import { createHash, randomBytes, randomUUID } from 'node:crypto';
import { PrismaService } from '../prisma/prisma.service';
import { StorageService, StoredAsset } from '../storage/storage.service';
import { MailService } from '../mail/mail.service';
import { ForgotPasswordDto, LoginDto, RegisterDto, ResetPasswordDto } from './auth.dto';
import { serialize } from '../common/serialize';

const sessionSelect = {
  id: true, first_name: true, last_name: true, email: true, document_number: true, phone: true,
  status: true, global_role: true,
  media_assets_users_profile_photo_asset_idTomedia_assets: { select: { id: true, url: true, mime_type: true } },
  event_assignments: {
    where: { status: 'ACTIVA', start_date: { lte: new Date() }, OR: [{ end_date: null }, { end_date: { gt: new Date() } }] },
    select: { id: true, role: true, scope: true, status: true, start_date: true, end_date: true,
      events: { select: { id: true, name: true, start_at: true, end_at: true, location: true, status: true, access_mode: true } } },
    orderBy: { start_date: 'desc' as const },
  },
} satisfies Prisma.usersSelect;

@Injectable()
export class AuthService {
  constructor(private readonly prisma: PrismaService, private readonly jwt: JwtService,
    private readonly storage: StorageService, private readonly mail: MailService) {}

  async register(dto: RegisterDto, file?: Express.Multer.File) {
    if (!file) throw new BadRequestException('La fotografía de perfil es obligatoria.');
    if (!dto.termsAccepted) throw new BadRequestException('Debes aceptar los términos y condiciones.');
    if (dto.password !== dto.confirmPassword) throw new BadRequestException('Las contraseñas no coinciden.');
    const email = dto.email.trim().toLowerCase();
    const document = dto.documentNumber.trim().toUpperCase();
    const duplicate = await this.prisma.users.findFirst({ where: { OR: [{ email: { equals: email, mode: 'insensitive' } }, { document_number: document }] } });
    if (duplicate?.email.toLowerCase() === email) throw new ConflictException('Ya existe una cuenta con ese correo.');
    if (duplicate) throw new ConflictException('Ya existe una cuenta con ese CI/documento.');
    const uploaded = await this.storage.uploadProfile(file);
    try {
      const user = await this.prisma.$transaction(async tx => {
        const asset = await this.createAsset(tx, uploaded, null);
        const created = await tx.users.create({ data: {
          keycloak_id: randomUUID(), password_hash: await argon2.hash(dto.password, { type: argon2.argon2id }),
          global_role: 'USER', first_name: dto.firstName.trim(), last_name: dto.lastName.trim(),
          email, document_number: document, phone: dto.phone.trim(), profile_photo_asset_id: asset.id,
          status: 'ACTIVE', terms_accepted_at: new Date(),
        }, select: { id: true } });
        await tx.media_assets.update({ where: { id: asset.id }, data: { uploaded_by: created.id } });
        return created;
      });
      return { session: await this.buildSession(user.id), token: await this.jwt.signAsync({ sub: user.id.toString() }) };
    } catch (error) {
      await this.storage.remove(uploaded.publicId).catch(() => undefined);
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

  async buildSession(userId: bigint, assignmentId?: string) {
    const user = await this.prisma.users.findUnique({ where: { id: userId }, select: sessionSelect });
    if (!user || user.status !== 'ACTIVE') throw new UnauthorizedException('Sesión inválida.');
    let currentAssignment = null;
    if (user.event_assignments.length === 1) currentAssignment = user.event_assignments[0];
    if (assignmentId) currentAssignment = user.event_assignments.find(a => a.id.toString() === assignmentId) || null;
    const route = this.routeFor(user.global_role, currentAssignment?.role, currentAssignment?.scope);
    return serialize({ user: { id: user.id, firstName: user.first_name, lastName: user.last_name, email: user.email,
      documentNumber: user.document_number, phone: user.phone, status: user.status, globalRole: user.global_role,
      photo: user.media_assets_users_profile_photo_asset_idTomedia_assets },
      assignments: user.event_assignments, currentAssignment, requiresEventSelection: user.event_assignments.length > 1 && !currentAssignment,
      homeRoute: route });
  }

  private routeFor(globalRole: string, role?: string, scope?: string | null) {
    if (globalRole === 'ADMIN') return '/admin';
    if (!role) return '/app';
    if (role === 'ORGANIZER') return '/organizer';
    if (role === 'SUPERVISOR') return scope === 'MANILLAS' ? '/supervisor/wristbands' : '/supervisor/access';
    return ({ RECARGADOR: '/recharger', BUSINESS_USER: '/business', HELPER: '/helper', REFUND_OPERATOR: '/refunds' } as Record<string,string>)[role] || '/app';
  }

  async forgotPassword(dto: ForgotPasswordDto) {
    const user = await this.prisma.users.findFirst({ where: { email: { equals: dto.email.trim().toLowerCase(), mode: 'insensitive' }, status: 'ACTIVE' } });
    if (user) {
      const token = randomBytes(32).toString('hex');
      await this.prisma.password_reset_tokens.create({ data: { user_id: user.id, token_hash: this.hashToken(token), expires_at: new Date(Date.now() + 30 * 60_000) } });
      await this.mail.sendPasswordReset(user.email, token);
    }
    return { message: 'Si el correo está registrado, recibirás un enlace de recuperación.' };
  }

  async claimInvitation(userId: bigint, email: string, token: string) {
    const digest = createHash('sha256').update(token).digest('hex');
    const invitation = await this.prisma.invitations.findUnique({ where: { token: digest }, include: { tickets: true } });
    if (!invitation || invitation.status !== 'PENDIENTE' || invitation.expires_at <= new Date()) throw new BadRequestException('La invitación no es válida o ya venció.');
    if (invitation.email.trim().toLowerCase() !== email.trim().toLowerCase()) throw new BadRequestException('Inicia sesión con el correo destinatario de la invitación.');
    await this.prisma.$transaction(async (tx) => {
      const claimed = await tx.invitations.updateMany({ where: { id: invitation.id, status: 'PENDIENTE', expires_at: { gt: new Date() } }, data: { status: 'RECLAMADA' } });
      if (claimed.count !== 1) throw new ConflictException('La invitación ya fue reclamada.');
      await tx.tickets.update({ where: { id: invitation.ticket_id }, data: { beneficiary_user_id: userId, beneficiary_email: email.trim().toLowerCase() } });
    });
    return { message: 'Entrada reclamada correctamente.', ticketId: invitation.ticket_id.toString() };
  }

  async resetPassword(dto: ResetPasswordDto) {
    if (dto.password !== dto.confirmPassword) throw new BadRequestException('Las contraseñas no coinciden.');
    await this.prisma.$transaction(async tx => {
      const records = await tx.$queryRaw<Array<{ id: bigint; user_id: bigint; expires_at: Date; used_at: Date | null }>>`
        SELECT id, user_id, expires_at, used_at
        FROM password_reset_tokens
        WHERE token_hash = ${this.hashToken(dto.token)}
        FOR UPDATE
      `;
      const record = records[0];
      if (!record) throw new BadRequestException('El enlace de recuperación no es válido.');
      if (record.used_at) throw new BadRequestException('Este enlace ya fue utilizado.');
      if (record.expires_at <= new Date()) throw new BadRequestException('El enlace de recuperación venció.');

      await tx.users.update({ where: { id: record.user_id }, data: { password_hash: await argon2.hash(dto.password, { type: argon2.argon2id }) } });
      const consumed = await tx.password_reset_tokens.updateMany({ where: { id: record.id, used_at: null }, data: { used_at: new Date() } });
      if (consumed.count !== 1) throw new BadRequestException('Este enlace ya fue utilizado.');
    });
    return { message: 'Contraseña actualizada correctamente.' };
  }
  private hashToken(token: string) { return createHash('sha256').update(token).digest('hex'); }

}
