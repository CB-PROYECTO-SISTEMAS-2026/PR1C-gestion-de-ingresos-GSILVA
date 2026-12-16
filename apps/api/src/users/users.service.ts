import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { StorageService } from '../storage/storage.service';
import { UpdateProfileDto } from './users.dto';
import { serialize } from '../common/serialize';
import { assertDocumentAvailable, normalizeDocument } from '../common/identity';
import { assertProfilePhoto } from '../storage/image-meta';
import { recordAudit } from '../audit/audit.service';

export const PHOTO_LOCK_HOURS = 24;

@Injectable()
export class UsersService {
  constructor(private readonly prisma: PrismaService, private readonly storage: StorageService) {}

  async profile(id: bigint) {
    const user = await this.prisma.users.findUnique({ where:{id}, select:{ id:true,first_name:true,last_name:true,email:true,document_number:true,phone:true,status:true,global_role:true,photo_change_allowed_until:true,
      media_assets_users_profile_photo_asset_idTomedia_assets:{select:{id:true,url:true,mime_type:true,original_filename:true}} } });
    if (!user) throw new NotFoundException('Usuario no encontrado.');
    const lock = await this.photoLock(id);
    return serialize({ id:user.id, firstName:user.first_name,lastName:user.last_name,email:user.email,documentNumber:user.document_number,phone:user.phone,status:user.status,globalRole:user.global_role,photo:user.media_assets_users_profile_photo_asset_idTomedia_assets,
      photoPolicy: { locked: !!lock && !this.exceptionActive(user.photo_change_allowed_until), reason: lock?.reason ?? null, event: lock?.event ?? null, exceptionUntil: this.exceptionActive(user.photo_change_allowed_until) ? user.photo_change_allowed_until : null } });
  }
  async update(id: bigint, dto: UpdateProfileDto) {
    await this.prisma.users.update({ where:{id}, data:{ first_name:dto.firstName?.trim(), last_name:dto.lastName?.trim(), phone:dto.phone?.trim(), updated_at:new Date() } });
    return this.profile(id);
  }

  /** Cuentas anteriores al CI obligatorio lo registran una única vez; después queda protegido como el correo. */
  async completeDocument(id: bigint, raw: string) {
    const document = normalizeDocument(raw);
    await this.prisma.$transaction(async tx => {
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${'ci:' + document.replace(/[^A-Z0-9]/g, '')}))`;
      const user = await tx.users.findUnique({ where: { id }, select: { document_number: true } });
      if (!user) throw new NotFoundException('Usuario no encontrado.');
      if (user.document_number) throw new ConflictException('Tu CI ya está registrado. Para corregirlo crea un caso de soporte.');
      await assertDocumentAvailable(tx, document, id);
      await tx.users.update({ where: { id }, data: { document_number: document, updated_at: new Date() } });
    });
    return this.profile(id);
  }

  private exceptionActive(until: Date | null) { return !!until && until > new Date(); }

  async updatePhoto(id: bigint, file?: Express.Multer.File) {
    if (!file) throw new BadRequestException('Selecciona una fotografía.');
    assertProfilePhoto(file);
    const old = await this.prisma.users.findUnique({ where:{id}, select: { id: true, profile_photo_asset_id: true, photo_change_allowed_until: true, photo_change_ticket_id: true } });
    if (!old) throw new NotFoundException('Usuario no encontrado.');
    const lock = await this.photoLock(id);
    const authorized = this.exceptionActive(old.photo_change_allowed_until);
    if (lock && !authorized) throw new ConflictException({ statusCode: 409, code: 'FOTO_BLOQUEADA', message: `${lock.reason} Si necesitas cambiarla, crea un caso de soporte de tipo Fotografía.` });
    const uploaded = await this.storage.uploadProfile(file);
    try {
      await this.prisma.$transaction(async tx => {
        const asset = await tx.media_assets.create({ data:{ provider:uploaded.provider,public_id:uploaded.publicId,url:uploaded.secureUrl,mime_type:uploaded.mimeType,size_bytes:BigInt(uploaded.bytes),uploaded_by:id,original_filename:uploaded.originalFilename,width:uploaded.width,height:uploaded.height,resource_type:'image' } });
        // La excepción autorizada se consume con un solo cambio.
        await tx.users.update({ where:{id}, data:{ profile_photo_asset_id:asset.id, updated_at:new Date(), ...(lock && authorized ? { photo_change_allowed_until: null, photo_change_ticket_id: null } : {}) } });
        await tx.profile_photo_changes.create({ data: { user_id: id, previous_asset_id: old.profile_photo_asset_id, new_asset_id: asset.id, actor_user_id: id, mode: !old.profile_photo_asset_id ? 'INITIAL' : lock && authorized ? 'AUTHORIZED' : 'FREE', support_ticket_id: lock && authorized ? old.photo_change_ticket_id : null, reason: lock && authorized ? 'Cambio excepcional autorizado por soporte' : null } });
        if (lock && authorized) await recordAudit(tx, { eventId: lock.event?.id ?? null, actorUserId: id, action: 'FOTO_CAMBIADA_EXCEPCION', entityType: 'USER', entityId: id, result: 'SUCCESS', metadata: { previousAssetId: old.profile_photo_asset_id?.toString() ?? null, newAssetId: asset.id.toString(), supportTicketId: old.photo_change_ticket_id?.toString() ?? null } });
      });
    } catch (error) { await this.storage.remove(uploaded.publicId).catch(()=>undefined); throw error; }
    // La foto anterior se conserva en Cloudinary y en `profile_photo_changes` para trazabilidad: no se elimina.
    return this.profile(id);
  }

  async photoHistory(id: bigint) {
    return serialize(await this.prisma.profile_photo_changes.findMany({ where: { user_id: id }, orderBy: { id: 'desc' }, take: 20, select: { id: true, mode: true, reason: true, created_at: true, new_asset: { select: { url: true } } } }));
  }

  /**
   * La fotografía es la verificación visual del control de acceso: se congela desde 24 h antes del inicio
   * de un evento con entrada aprobada hasta su fin, y mientras la persona figure DENTRO de un evento.
   */
  async photoLock(userId: bigint) {
    const now = new Date();
    const [ticket, inside] = await Promise.all([
      this.prisma.tickets.findFirst({ where: { beneficiary_user_id: userId, status: 'VALIDA', orders: { status: 'APROBADA' },
        events: { status: { in: ['PROGRAMADO', 'ACTIVO'] }, start_at: { lte: new Date(now.getTime() + PHOTO_LOCK_HOURS * 3_600_000) }, end_at: { gt: now } } }, select: { events: { select: { id: true, name: true, start_at: true } } }, orderBy: { events: { start_at: 'asc' } } }),
      this.prisma.event_attendee_state.findFirst({ where: { user_id: userId, presence_status: 'DENTRO' }, select: { events: { select: { id: true, name: true, start_at: true } } } }),
    ]);
    if (ticket) return { event: ticket.events, reason: ticket.events.start_at <= now ? `No puedes cambiar tu fotografía mientras se desarrolla ${ticket.events.name}: el personal la usa para verificar tu identidad.` : `Tu fotografía está bloqueada desde 24 horas antes de ${ticket.events.name}: el personal la usará para verificar tu identidad.` };
    if (inside) return { event: inside.events, reason: `Figuras dentro de ${inside.events.name}; tu fotografía no puede cambiarse ahora.` };
    return null;
  }
}
