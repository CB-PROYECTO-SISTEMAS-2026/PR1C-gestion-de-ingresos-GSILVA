import { BadRequestException, ConflictException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { serialize } from '../common/serialize';
import { BusinessInput, CreateEventDto, StaffInput, TicketTypeInput, UpdateEventDto } from './event-management.dto';

export const idOf = (value: string | number) => {
  if (!/^\d+$/.test(String(value)) || BigInt(value) < 1n) throw new BadRequestException('Identificador inválido.');
  return BigInt(value);
};

const eventInclude = {
  organizations: { select: { id: true, name: true, contact_email: true } },
  media_assets_events_banner_asset_idTomedia_assets: { select: { id: true, url: true } },
  media_assets_events_logo_asset_idTomedia_assets: { select: { id: true, url: true } },
  media_assets_events_bank_qr_asset_idTomedia_assets: { select: { id: true, url: true } },
  ticket_types: { orderBy: { created_at: 'asc' as const } },
  event_assignments: { include: { users: { select: { id: true, first_name: true, last_name: true, email: true } } } },
  event_businesses: { include: { businesses: true } },
  event_stores: { include: { stores: true } },
};

@Injectable()
export class EventManagementService {
  constructor(private readonly prisma: PrismaService) {}

  assertAdmin(session: any) {
    if (session?.user?.globalRole !== 'ADMIN') throw new ForbiddenException('Solo administración puede modificar eventos.');
  }

  private validateDates(start: Date, end: Date, cutoff?: Date | null) {
    if (end <= start) throw new BadRequestException('La fecha de fin debe ser posterior al inicio.');
    if (cutoff && cutoff > end) throw new BadRequestException('El límite de manilla debe ser anterior al fin del evento.');
  }

  private validateTypes(types: TicketTypeInput[], capacity: number) {
    if (!types?.length) throw new BadRequestException('Agrega al menos un tipo de entrada.');
    if (types.length > 1 && types.some(t => !t.quota)) throw new BadRequestException('Cada tipo requiere un cupo cuando hay varios tipos.');
    if (types.reduce((sum, t) => sum + (t.quota ?? capacity), 0) > capacity) throw new BadRequestException('Los cupos de entradas superan el aforo.');
    for (const t of types) if (t.saleStartAt && t.saleEndAt && new Date(t.saleEndAt) <= new Date(t.saleStartAt)) throw new BadRequestException('El periodo de venta es inválido.');
  }

  private async publicAsset(tx: Prisma.TransactionClient, id: string | undefined, userId: bigint) {
    if (!id) return undefined;
    const asset = await tx.media_assets.findUnique({ where: { id: idOf(id) }, select: { id: true, public_id: true, uploaded_by: true, mime_type: true } });
    if (!asset || asset.uploaded_by !== userId || !asset.public_id.startsWith('gestion-ingresos/events/') || !['image/jpeg','image/png','image/webp'].includes(asset.mime_type)) throw new BadRequestException('Selecciona una imagen de evento subida por tu cuenta.');
    return asset.id;
  }

  async list(session: any, status?: string, search?: string) {
    const admin = session?.user?.globalRole === 'ADMIN';
    const userId = idOf(session.user.id);
    const where: Prisma.eventsWhereInput = {
      ...(status ? { status } : {}),
      ...(search ? { name: { contains: search, mode: 'insensitive' } } : {}),
      ...(!admin ? { OR: [
        { organizations: { organization_members: { some: { user_id: userId } } } },
        { event_assignments: { some: { user_id: userId, role: 'ORGANIZER', status: 'ACTIVA' } } },
      ] } : {}),
    };
    return serialize(await this.prisma.events.findMany({ where, select: { id: true, name: true, start_at: true, end_at: true, location: true, status: true, access_mode: true, max_capacity: true, organizations: { select: { id: true, name: true } } }, orderBy: { start_at: 'desc' } }));
  }

  async detail(session: any, eventId: bigint) {
    const event = await this.prisma.events.findUnique({ where: { id: eventId }, include: eventInclude });
    if (!event) throw new NotFoundException('Evento no encontrado.');
    if (session.user.globalRole !== 'ADMIN') {
      const userId = idOf(session.user.id);
      const related = await this.prisma.organization_members.findFirst({ where: { organization_id: event.organization_id, user_id: userId } });
      const assigned = event.event_assignments.some(a => a.user_id === userId && a.role === 'ORGANIZER' && a.status === 'ACTIVA');
      if (!related && !assigned) throw new ForbiddenException('No tienes acceso a este evento.');
    }
    const [capacity, physicalTicketCount] = await Promise.all([
      this.capacity(eventId),
      this.prisma.tickets.count({ where: { event_id: eventId, status: 'VALIDA', access_mode: 'PHYSICAL', orders: { status: 'APROBADA' } } }),
    ]);
    return serialize({ ...event, capacity, physicalTicketCount });
  }

  async assertCapacity(eventId: bigint, quantity: number, tx: Prisma.TransactionClient) {
    if (!Number.isInteger(quantity) || quantity < 1) throw new BadRequestException('La cantidad debe ser mayor que cero.');
    // Serialize capacity checks for one event so parallel checkouts cannot oversell.
    await tx.$queryRaw`SELECT id FROM events WHERE id = ${eventId} FOR UPDATE`;
    const available = await this.capacity(eventId, tx);
    if (quantity > available.available) throw new ConflictException('No hay suficientes cupos disponibles.');
    return available;
  }

  async capacity(eventId: bigint, tx: Prisma.TransactionClient = this.prisma) {
    const event = await tx.events.findUnique({ where: { id: eventId }, select: { max_capacity: true } });
    if (!event) throw new NotFoundException('Evento no encontrado.');
    const [confirmed, pending] = await Promise.all([
      tx.tickets.count({ where: { event_id: eventId, orders: { status: 'APROBADA' }, status: 'VALIDA' } }),
      tx.tickets.count({ where: { event_id: eventId, status: 'PENDIENTE', orders: { OR: [
        { status: 'PENDIENTE_APROBACION' },
        { status: 'ESPERANDO_PAGO', reservation_expires_at: { gt: new Date() } },
      ] } } }),
    ]);
    return { total: event.max_capacity, confirmed, reserved: pending, available: Math.max(0, event.max_capacity - confirmed - pending) };
  }

  async create(session: any, dto: CreateEventDto) {
    this.assertAdmin(session);
    if (!!dto.organizationId === !!dto.newOrganization) throw new BadRequestException('Selecciona o registra un organizador.');
    this.validateTypes(dto.ticketTypes, dto.maxCapacity);
    const start = new Date(dto.startAt), end = new Date(dto.endAt), cutoff = dto.wristbandCutoffAt ? new Date(dto.wristbandCutoffAt) : null;
    this.validateDates(start, end, cutoff);
    if (dto.accessMode === 'PHYSICAL_WRISTBAND' && !cutoff) throw new BadRequestException('Indica el límite para manilla física.');
    const result = await this.prisma.$transaction(async tx => {
      const orgId = dto.newOrganization ? (await tx.organizations.create({ data: { name: dto.newOrganization.name.trim(), tax_id: dto.newOrganization.taxId, contact_email: dto.newOrganization.contactEmail, contact_phone: dto.newOrganization.contactPhone } })).id : idOf(dto.organizationId!);
      if (!dto.newOrganization && !await tx.organizations.findUnique({ where: { id: orgId } })) throw new BadRequestException('Organizador inexistente.');
      const logoAssetId = await this.publicAsset(tx, dto.logoAssetId, idOf(session.user.id));
      const bannerAssetId = await this.publicAsset(tx, dto.bannerAssetId, idOf(session.user.id));
      const event = await tx.events.create({ data: { organization_id: orgId, name: dto.name.trim(), description: dto.description, start_at: start, end_at: end, location: dto.location.trim(), max_capacity: dto.maxCapacity, access_mode: dto.accessMode, wristband_cutoff_at: cutoff, primary_color: dto.primaryColor, accent_color: dto.accentColor, logo_asset_id: logoAssetId, banner_asset_id: bannerAssetId, status: 'PROGRAMADO' } });
      await tx.ticket_types.createMany({ data: dto.ticketTypes.map(t => ({ event_id: event.id, name: t.name.trim(), description: t.description, price: t.price, quota: t.quota ?? dto.maxCapacity, sale_start_at: t.saleStartAt ? new Date(t.saleStartAt) : null, sale_end_at: t.saleEndAt ? new Date(t.saleEndAt) : null, is_active: t.isActive ?? true })) });
      await this.assignBusinesses(tx, event.id, dto.businessIds ?? [], dto.storeIds ?? []);
      for (const userId of [...new Set(dto.organizerUserIds ?? [])]) {
        await this.assignStaff(tx, event.id, { userId, role: 'ORGANIZER' } as StaffInput);
      }
      for (const staff of dto.staff ?? []) await this.assignStaff(tx, event.id, staff);
      return event;
    }, { maxWait: 5_000, timeout: 30_000 });
    return this.detail(session, result.id);
  }

  async update(session: any, eventId: bigint, dto: UpdateEventDto) {
    this.assertAdmin(session);
    return serialize(await this.prisma.$transaction(async tx => {
      await tx.$queryRaw`SELECT id FROM events WHERE id = ${eventId} FOR UPDATE`;
      const old = await tx.events.findUnique({ where: { id: eventId } });
      if (!old) throw new NotFoundException('Evento no encontrado.');
      const start = dto.startAt ? new Date(dto.startAt) : old.start_at, end = dto.endAt ? new Date(dto.endAt) : old.end_at;
      const cutoff = dto.wristbandCutoffAt ? new Date(dto.wristbandCutoffAt) : old.wristband_cutoff_at;
      this.validateDates(start, end, cutoff);
      if (dto.maxCapacity !== undefined) {
        const cap = await this.capacity(eventId, tx);
        if (dto.maxCapacity < cap.confirmed + cap.reserved) throw new ConflictException('El aforo es menor que las entradas confirmadas y reservadas.');
        const quotas = await tx.ticket_types.aggregate({ where: { event_id: eventId }, _sum: { quota: true } });
        if ((quotas._sum.quota ?? 0) > dto.maxCapacity) throw new ConflictException('Reduce primero los cupos de tipos de entrada.');
      }
      if (dto.organizationId && !await tx.organizations.findUnique({ where: { id: idOf(dto.organizationId) } })) throw new BadRequestException('Organizador inexistente.');
      const logoAssetId = await this.publicAsset(tx, dto.logoAssetId, idOf(session.user.id));
      const bannerAssetId = await this.publicAsset(tx, dto.bannerAssetId, idOf(session.user.id));
      const bankQrAssetId = await this.publicAsset(tx, dto.bankQrAssetId, idOf(session.user.id));
      return tx.events.update({ where: { id: eventId }, data: { name: dto.name, description: dto.description, start_at: start, end_at: end, location: dto.location, max_capacity: dto.maxCapacity, access_mode: dto.accessMode, wristband_cutoff_at: cutoff, primary_color: dto.primaryColor, accent_color: dto.accentColor, organization_id: dto.organizationId ? idOf(dto.organizationId) : undefined, logo_asset_id: logoAssetId, banner_asset_id: bannerAssetId, bank_qr_asset_id: bankQrAssetId, bank_instructions: dto.bankInstructions, status: dto.status, updated_at: new Date() } });
    }));
  }

  async saveType(session: any, eventId: bigint, dto: TicketTypeInput, typeId?: bigint) {
    this.assertAdmin(session);
    if (dto.saleStartAt && dto.saleEndAt && new Date(dto.saleEndAt) <= new Date(dto.saleStartAt)) throw new BadRequestException('El periodo de venta es inválido.');
    return serialize(await this.prisma.$transaction(async tx => {
      await tx.$queryRaw`SELECT id FROM events WHERE id = ${eventId} FOR UPDATE`;
      const event = await tx.events.findUnique({ where: { id: eventId } });
      if (!event) throw new NotFoundException('Evento no encontrado.');
      const old = typeId ? await tx.ticket_types.findFirst({ where: { id: typeId, event_id: eventId } }) : null;
      if (typeId && !old) throw new NotFoundException('Tipo de entrada no encontrado.');
      const sold = typeId ? await tx.tickets.count({ where: { ticket_type_id: typeId, orders: { OR: [{ status: 'APROBADA' }, { status: 'PENDIENTE_APROBACION' }, { status: 'ESPERANDO_PAGO', reservation_expires_at: { gt: new Date() } }] } } }) : 0;
      const quota = dto.quota ?? old?.quota ?? event.max_capacity;
      if (quota < sold) throw new ConflictException('El cupo es menor que las entradas comprometidas.');
      const others = await tx.ticket_types.aggregate({ where: { event_id: eventId, ...(typeId ? { id: { not: typeId } } : {}) }, _sum: { quota: true } });
      if ((others._sum.quota ?? 0) + quota > event.max_capacity) throw new ConflictException('La suma de cupos supera el aforo.');
      const data = { name: dto.name.trim(), description: dto.description, price: dto.price, quota, is_active: dto.isActive ?? true, sale_start_at: dto.saleStartAt ? new Date(dto.saleStartAt) : null, sale_end_at: dto.saleEndAt ? new Date(dto.saleEndAt) : null };
      return typeId ? tx.ticket_types.update({ where: { id: typeId }, data }) : tx.ticket_types.create({ data: { ...data, event_id: eventId } });
    }));
  }

  async disableType(session: any, eventId: bigint, typeId: bigint) {
    this.assertAdmin(session);
    const result = await this.prisma.ticket_types.updateMany({ where: { id: typeId, event_id: eventId }, data: { is_active: false } });
    if (!result.count) throw new NotFoundException('Tipo de entrada no encontrado.');
    return { message: 'Tipo de entrada desactivado.' };
  }

  private async assignStaff(tx: Prisma.TransactionClient, eventId: bigint, dto: StaffInput) {
    const userId = idOf(dto.userId);
    if (!await tx.users.findFirst({ where: { id: userId, status: 'ACTIVE' } })) throw new BadRequestException('La cuenta de personal debe existir y estar activa.');
    if (dto.role === 'SUPERVISOR' && !dto.scope) throw new BadRequestException('Selecciona Accesos o Manillas.');
    if (dto.role !== 'SUPERVISOR' && dto.scope) throw new BadRequestException('Esta especialidad no aplica al rol.');
    if (dto.role === 'BUSINESS_USER') {
      if (!dto.businessId || dto.storeId) throw new BadRequestException('Selecciona el negocio del usuario.');
      const businessId = idOf(dto.businessId);
      if (!await tx.event_businesses.findUnique({ where: { event_id_business_id: { event_id: eventId, business_id: businessId } } })) throw new BadRequestException('El negocio no participa en este evento.');
      await tx.business_memberships.upsert({ where: { business_id_user_id: { business_id: businessId, user_id: userId } }, create: { business_id: businessId, user_id: userId }, update: {} });
    } else if (dto.businessId) throw new BadRequestException('El negocio solo aplica al usuario de negocio.');
    if (dto.role === 'HELPER') {
      if (!dto.storeId) throw new BadRequestException('Selecciona la tienda del ayudante.');
      const storeId = idOf(dto.storeId);
      if (!await tx.event_stores.findUnique({ where: { event_id_store_id: { event_id: eventId, store_id: storeId } } })) throw new BadRequestException('La tienda no participa en este evento.');
      const helper = await tx.helper_assignments.findFirst({ where: { event_id: eventId, user_id: userId, store_id: storeId, status: 'ACTIVA' } });
      if (!helper) await tx.helper_assignments.create({ data: { event_id: eventId, user_id: userId, store_id: storeId } });
    } else if (dto.storeId) throw new BadRequestException('La tienda solo aplica al ayudante.');
    if (dto.role === 'ORGANIZER') {
      const event = await tx.events.findUniqueOrThrow({ where: { id: eventId }, select: { organization_id: true } });
      await tx.organization_members.upsert({ where: { organization_id_user_id: { organization_id: event.organization_id, user_id: userId } }, create: { organization_id: event.organization_id, user_id: userId }, update: {} });
    }
    const existing = await tx.event_assignments.findFirst({ where: { event_id: eventId, user_id: userId, role: dto.role, scope: dto.scope ?? null, status: 'ACTIVA' } });
    return existing ?? tx.event_assignments.create({ data: { event_id: eventId, user_id: userId, role: dto.role, scope: dto.scope } });
  }

  async addStaff(session: any, eventId: bigint, dto: StaffInput) {
    this.assertAdmin(session);
    if (!await this.prisma.events.findUnique({ where: { id: eventId } })) throw new NotFoundException('Evento no encontrado.');
    return serialize(await this.prisma.$transaction(tx => this.assignStaff(tx, eventId, dto)));
  }

  async endStaff(session: any, eventId: bigint, assignmentId: bigint) {
    this.assertAdmin(session);
    return this.prisma.$transaction(async tx => {
      await tx.$queryRaw`SELECT id FROM event_assignments WHERE id = ${assignmentId} FOR UPDATE`;
      const assignment = await tx.event_assignments.findFirst({ where: { id: assignmentId, event_id: eventId, status: 'ACTIVA' } });
      if (!assignment) throw new NotFoundException('Asignación activa no encontrada.');
      await tx.event_assignments.update({ where: { id: assignmentId }, data: { status: 'FINALIZADA', end_date: new Date() } });
      if (assignment.role === 'HELPER') await tx.helper_assignments.updateMany({ where: { event_id: eventId, user_id: assignment.user_id, status: 'ACTIVA' }, data: { status: 'FINALIZADA', end_date: new Date() } });
      return { message: 'Asignación finalizada; su historial permanece.' };
    });
  }

  private async assignBusinesses(tx: Prisma.TransactionClient, eventId: bigint, businessIds: string[], storeIds: string[]) {
    const selectedBusinesses = [...new Set(businessIds.map(idOf))];
    const selectedStores = [...new Set(storeIds.map(idOf))];
    if (!selectedBusinesses.length && !selectedStores.length) return;
    const businesses = await tx.businesses.findMany({ where: { id: { in: selectedBusinesses } }, select: { id: true } });
    if (businesses.length !== selectedBusinesses.length) throw new BadRequestException('Negocio inexistente.');
    const stores = await tx.stores.findMany({ where: { id: { in: selectedStores } }, select: { id: true, business_id: true } });
    const businessSet = new Set(selectedBusinesses);
    if (stores.length !== selectedStores.length || stores.some(store => !businessSet.has(store.business_id))) throw new BadRequestException('Las tiendas seleccionadas deben pertenecer a los negocios participantes.');
    await tx.event_businesses.createMany({ data: selectedBusinesses.map(businessId => ({ event_id: eventId, business_id: businessId })), skipDuplicates: true });
    if (stores.length) await tx.event_stores.createMany({ data: stores.map(store => ({ event_id: eventId, store_id: store.id })), skipDuplicates: true });
  }

  async addBusiness(session: any, eventId: bigint, dto: BusinessInput) {
    this.assertAdmin(session);
    if (!await this.prisma.events.findUnique({ where: { id: eventId } })) throw new NotFoundException('Evento no encontrado.');
    await this.prisma.$transaction(tx => this.assignBusinesses(tx, eventId, [dto.businessId], dto.storeIds), { maxWait: 5_000, timeout: 15_000 });
    return this.detail(session, eventId);
  }

  async catalogs(session: any) {
    this.assertAdmin(session);
    const [organizations, businesses, users] = await Promise.all([
      this.prisma.organizations.findMany({ select: { id: true, name: true }, orderBy: { name: 'asc' } }),
      this.prisma.businesses.findMany({ include: { stores: { select: { id: true, name: true } } }, orderBy: { name: 'asc' } }),
      this.prisma.users.findMany({ where: { status: 'ACTIVE' }, select: { id: true, first_name: true, last_name: true, email: true }, orderBy: { first_name: 'asc' } }),
    ]);
    return serialize({ organizations, businesses, users });
  }
}
