import { BadRequestException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { serialize } from '../common/serialize';
import { StorageService } from '../storage/storage.service';

@Injectable()
export class EventListingService {
  constructor(private readonly prisma: PrismaService, private readonly storage: StorageService) {}

  async list(session: any, search?: string, status?: string) {
    this.assertAdmin(session);
    const normalizedStatus = status?.trim().toUpperCase();
    return serialize(await this.prisma.events.findMany({
      where: {
        ...(normalizedStatus && normalizedStatus !== 'TODOS' ? { status: normalizedStatus } : {}),
        ...(search?.trim() ? { OR: [
          { name: { contains: search.trim(), mode: 'insensitive' } },
          { location: { contains: search.trim(), mode: 'insensitive' } },
          { organizations: { name: { contains: search.trim(), mode: 'insensitive' } } },
        ] } : {}),
      },
      select: { id: true, name: true, description: true, start_at: true, end_at: true, location: true, max_capacity: true, access_mode: true, status: true, bank_instructions: true, media_assets_events_bank_qr_asset_idTomedia_assets: { select: { url: true } }, organizations: { select: { id: true, name: true } } },
      orderBy: { start_at: 'asc' },
    }));
  }

  async detail(session: any, eventId: bigint) {
    this.assertAdmin(session);
    const event = await this.prisma.events.findUnique({
      where: { id: eventId },
      select: { id: true, name: true, description: true, start_at: true, end_at: true, location: true, max_capacity: true, access_mode: true, status: true, organizations: { select: { id: true, name: true } } },
    });
    if (!event) throw new NotFoundException('Evento no encontrado.');
    return serialize(event);
  }

  async uploadBankQr(session: any, eventId: bigint, file: Express.Multer.File, instructions?: string) {
    this.assertAdmin(session);
    if (instructions && instructions.length > 1000) throw new BadRequestException('Las instrucciones no pueden superar 1000 caracteres.');
    const uploaded = await this.storage.uploadEventImage(file);
    try {
      const event = await this.prisma.$transaction(async (tx) => {
        const current = await tx.events.findUnique({ where: { id: eventId }, select: { bank_qr_asset_id: true } });
        if (!current) throw new NotFoundException('Evento no encontrado.');
        const asset = await tx.media_assets.create({ data: { provider: uploaded.provider, public_id: uploaded.publicId, url: uploaded.secureUrl, mime_type: uploaded.mimeType, size_bytes: BigInt(uploaded.bytes), original_filename: uploaded.originalFilename, width: uploaded.width, height: uploaded.height, resource_type: 'image' } });
        const changed = await tx.events.update({ where: { id: eventId }, data: { bank_qr_asset_id: asset.id, bank_instructions: instructions?.trim() || null }, select: { id: true, bank_instructions: true, media_assets_events_bank_qr_asset_idTomedia_assets: { select: { url: true } } } });
        return { changed, previousAssetId: current.bank_qr_asset_id };
      });
      return serialize({ eventId: event.changed.id, bankQrUrl: event.changed.media_assets_events_bank_qr_asset_idTomedia_assets?.url ?? null, bankInstructions: event.changed.bank_instructions });
    } catch (error) {
      await this.storage.remove(uploaded.publicId).catch(() => undefined);
      throw error;
    }
  }

  private assertAdmin(session: any) {
    if (session?.user?.globalRole !== 'ADMIN') throw new ForbiddenException('Solo el administrador puede consultar este listado.');
  }
}
