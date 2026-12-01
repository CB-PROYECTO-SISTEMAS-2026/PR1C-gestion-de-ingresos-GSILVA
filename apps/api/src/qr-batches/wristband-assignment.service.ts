import { BadRequestException, ConflictException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { createHash } from 'node:crypto';
import { PrismaService } from '../prisma/prisma.service';
import { serialize } from '../common/serialize';

@Injectable()
export class WristbandAssignmentService {
  constructor(private readonly prisma: PrismaService) {}

  private async assertSupervisor(session: any, eventId: bigint) {
    const userId = BigInt(session?.user?.id ?? 0);
    if (!userId) throw new ForbiddenException('Inicia sesión para continuar.');
    const assignment = await this.prisma.event_assignments.findFirst({
      where: { user_id: userId, event_id: eventId, role: 'SUPERVISOR', scope: { in: ['MANILLAS', 'AMBOS'] }, status: 'ACTIVA', start_date: { lte: new Date() }, OR: [{ end_date: null }, { end_date: { gt: new Date() } }] },
      select: { id: true },
    });
    if (!assignment) throw new ForbiddenException('Necesitas una asignación activa de Supervisor de Manillas para este evento.');
    return userId;
  }

  async search(session: any, eventId: bigint, query: string) {
    await this.assertSupervisor(session, eventId);
    const term = query.trim();
    if (term.length < 2) throw new BadRequestException('Escribe al menos dos caracteres para buscar.');
    const tickets = await this.prisma.tickets.findMany({
      where: { event_id: eventId, status: 'APROBADO', beneficiary_user_id: { not: null }, users: { OR: [
        { first_name: { contains: term, mode: 'insensitive' } }, { last_name: { contains: term, mode: 'insensitive' } },
        { email: { contains: term, mode: 'insensitive' } }, { document_number: { contains: term, mode: 'insensitive' } },
      ] } },
      select: { id: true, beneficiary_email: true, users: { select: { id: true, first_name: true, last_name: true, email: true, document_number: true, media_assets_users_profile_photo_asset_idTomedia_assets: { select: { url: true } } }, }, ticket_types: { select: { name: true } }, access_credentials: { select: { id: true, public_code: true, status: true } } },
      orderBy: { id: 'desc' }, take: 30,
    });
    return serialize(tickets.map((ticket) => ({ id: ticket.id, beneficiaryEmail: ticket.beneficiary_email, ticketType: ticket.ticket_types.name, user: ticket.users, credential: ticket.access_credentials[0] ?? null })));
  }

  async assign(session: any, eventId: bigint, ticketId: bigint, publicCode: string) {
    const userId = await this.assertSupervisor(session, eventId);
    const code = publicCode.trim();
    if (!code) throw new BadRequestException('Escanea o escribe el código QR de la manilla.');
    return serialize(await this.prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM events WHERE id = ${eventId} FOR UPDATE`;
      const ticket = await tx.tickets.findFirst({ where: { id: ticketId, event_id: eventId, status: 'APROBADO', beneficiary_user_id: { not: null } }, select: { id: true, beneficiary_user_id: true, access_credentials: { select: { id: true }, take: 1 } } });
      if (!ticket) throw new NotFoundException('La entrada aprobada no existe para este evento.');
      if (ticket.access_credentials.length) throw new ConflictException('Esta entrada ya tiene una credencial asignada.');
      const credential = await tx.access_credentials.findFirst({ where: { event_id: eventId, type: 'PHYSICAL', status: 'DISPONIBLE', ticket_id: null, OR: [{ public_code: code }, { token_hash: createHash('sha256').update(code).digest('hex') }] }, select: { id: true } });
      if (!credential) throw new ConflictException('El QR no existe, pertenece a otro evento o ya fue asignado.');
      const claim = await tx.access_credentials.updateMany({ where: { id: credential.id, status: 'DISPONIBLE', ticket_id: null }, data: { status: 'ASIGNADO', ticket_id: ticket.id } });
      if (claim.count !== 1) throw new ConflictException('Otro operador acaba de asignar este QR.');
      await tx.credential_assignments.create({ data: { credential_id: credential.id, ticket_id: ticket.id, user_id: ticket.beneficiary_user_id!, assigned_by: userId } });
      return { ticketId: ticket.id, credentialId: credential.id, status: 'ASIGNADO' };
    }, { timeout: 30000 }));
  }

  async replace(session: any, eventId: bigint, ticketId: bigint, publicCode: string) {
    const userId = await this.assertSupervisor(session, eventId);
    const code = publicCode.trim();
    if (!code) throw new BadRequestException('Escanea o escribe el código QR de la manilla nueva.');
    return serialize(await this.prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM events WHERE id = ${eventId} FOR UPDATE`;
      const ticket = await tx.tickets.findFirst({
        where: { id: ticketId, event_id: eventId, status: 'APROBADO', beneficiary_user_id: { not: null } },
        select: { id: true, beneficiary_user_id: true, access_credentials: { where: { status: { in: ['ASIGNADO', 'ACTIVO'] } }, orderBy: { id: 'desc' }, take: 1, select: { id: true, public_code: true } } },
      });
      const previous = ticket?.access_credentials[0];
      if (!ticket || !previous) throw new NotFoundException('No se encontró una manilla activa para esta entrada.');
      const next = await tx.access_credentials.findFirst({ where: { event_id: eventId, type: 'PHYSICAL', status: 'DISPONIBLE', ticket_id: null, OR: [{ public_code: code }, { token_hash: createHash('sha256').update(code).digest('hex') }] }, select: { id: true, public_code: true } });
      if (!next) throw new ConflictException('El QR nuevo no existe, pertenece a otro evento o ya fue asignado.');
      const claimed = await tx.access_credentials.updateMany({ where: { id: next.id, status: 'DISPONIBLE', ticket_id: null }, data: { status: 'ASIGNADO', ticket_id: ticket.id } });
      if (claimed.count !== 1) throw new ConflictException('Otro operador acaba de asignar este QR.');
      const invalidated = await tx.access_credentials.updateMany({ where: { id: previous.id, event_id: eventId, status: { in: ['ASIGNADO', 'ACTIVO'] }, ticket_id: ticket.id }, data: { status: 'INVALIDADO' } });
      if (invalidated.count !== 1) throw new ConflictException('La manilla anterior cambió de estado; vuelve a cargar la entrada.');
      await tx.credential_assignments.create({ data: { credential_id: next.id, ticket_id: ticket.id, user_id: ticket.beneficiary_user_id!, assigned_by: userId, previous_credential_id: previous.id, reason: 'Reposición de manilla' } });
      return { ticketId: ticket.id, previousCredentialId: previous.id, previousCode: previous.public_code, credentialId: next.id, publicCode: next.public_code, status: 'ASIGNADO' };
    }, { timeout: 30000 }));
  }
}
