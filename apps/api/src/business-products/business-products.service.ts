import { BadRequestException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { serialize } from '../common/serialize';

@Injectable()
export class BusinessProductsService {
  constructor(private readonly prisma: PrismaService) {}

  private async businessIds(session: any, eventId: bigint) {
    const userId = BigInt(session?.user?.id ?? 0);
    if (!userId) throw new ForbiddenException('Inicia sesión para continuar.');
    const now = new Date();
    const assignment = await this.prisma.event_assignments.findFirst({ where: { user_id: userId, event_id: eventId, role: 'BUSINESS_USER', status: 'ACTIVA', start_date: { lte: now }, OR: [{ end_date: null }, { end_date: { gt: now } }] }, select: { id: true } });
    if (!assignment) throw new ForbiddenException('Necesitas una asignación activa de Negocio para este evento.');
    const linked = await this.prisma.event_businesses.findMany({ where: { event_id: eventId, businesses: { business_memberships: { some: { user_id: userId } } } }, select: { business_id: true, businesses: { select: { id: true, name: true } } } });
    if (!linked.length) throw new ForbiddenException('Tu negocio no participa en este evento.');
    return linked;
  }

  async list(session: any, eventId: bigint) {
    const businesses = await this.businessIds(session, eventId);
    const ids = businesses.map((business) => business.business_id);
    const products = await this.prisma.products.findMany({ where: { business_id: { in: ids } }, include: { businesses: { select: { id: true, name: true } } }, orderBy: [{ business_id: 'asc' }, { name: 'asc' }] });
    return serialize({ businesses: businesses.map((business) => business.businesses), products });
  }

  async create(session: any, eventId: bigint, input: { businessId: string; name: string; basePrice: number; description?: string | null }) {
    const businesses = await this.businessIds(session, eventId);
    if (!/^\d+$/.test(input.businessId) || !businesses.some((business) => business.business_id === BigInt(input.businessId))) throw new ForbiddenException('El producto debe pertenecer a un negocio del evento.');
    return serialize(await this.prisma.products.create({ data: { business_id: BigInt(input.businessId), name: input.name.trim(), base_price: input.basePrice.toFixed(2), description: input.description?.trim() || null } }));
  }

  async update(session: any, eventId: bigint, productId: bigint, input: { name?: string; basePrice?: number; description?: string | null }) {
    const businesses = await this.businessIds(session, eventId);
    const current = await this.prisma.products.findFirst({ where: { id: productId, business_id: { in: businesses.map((business) => business.business_id) } }, select: { id: true } });
    if (!current) throw new NotFoundException('Producto no encontrado en los negocios de este evento.');
    const data: Record<string, unknown> = {};
    if (input.name !== undefined) data.name = input.name.trim();
    if (input.basePrice !== undefined) data.base_price = input.basePrice.toFixed(2);
    if (input.description !== undefined) data.description = input.description?.trim() || null;
    if (!Object.keys(data).length) throw new BadRequestException('Indica al menos un campo del producto para actualizar.');
    return serialize(await this.prisma.products.update({ where: { id: productId }, data }));
  }

  async remove(session: any, eventId: bigint, productId: bigint) {
    const businesses = await this.businessIds(session, eventId);
    const current = await this.prisma.products.findFirst({ where: { id: productId, business_id: { in: businesses.map((business) => business.business_id) } }, select: { id: true } });
    if (!current) throw new NotFoundException('Producto no encontrado en los negocios de este evento.');
    await this.prisma.products.delete({ where: { id: productId } });
    return { id: productId.toString(), deleted: true };
  }
}
