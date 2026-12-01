import { ConflictException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { createHash } from 'node:crypto';
import { PrismaService } from '../prisma/prisma.service';

const digest = (token: string) => createHash('sha256').update(token).digest('hex');

@Injectable()
export class TicketInvitationsService {
  constructor(private readonly prisma: PrismaService) {}

  async preview(token: string) {
    const invitation = await this.prisma.invitations.findUnique({
      where: { token: digest(token) },
      select: { email: true, status: true, expires_at: true, tickets: { select: { beneficiary_name: true, ticket_types: { select: { name: true } }, events: { select: { id: true, name: true, start_at: true, location: true } } } } },
    });
    if (!invitation) throw new NotFoundException('La invitación no existe o el enlace fue reemplazado.');
    const state = invitation.status !== 'PENDIENTE' ? invitation.status : invitation.expires_at <= new Date() ? 'EXPIRADA' : 'PENDIENTE';
    return { email: invitation.email, state, expiresAt: invitation.expires_at, beneficiaryName: invitation.tickets.beneficiary_name, ticketType: invitation.tickets.ticket_types.name, event: invitation.tickets.events };
  }

  async accept(user: { id: string; email: string; globalRole?: string }, token: string) {
    if (user.globalRole === 'ADMIN') throw new ForbiddenException('Una cuenta administradora no puede reclamar esta entrada.');
    return this.prisma.$transaction(async (tx) => {
      const invitation = await tx.invitations.findUnique({ where: { token: digest(token) }, select: { id: true, email: true, status: true, expires_at: true, ticket_id: true } });
      if (!invitation) throw new NotFoundException('La invitación no existe o el enlace fue reemplazado.');
      await tx.$queryRaw`SELECT id FROM invitations WHERE id = ${invitation.id} FOR UPDATE`;
      if (invitation.email.toLowerCase() !== user.email.toLowerCase()) throw new ForbiddenException('Esta invitación fue enviada a otro correo.');
      if (invitation.status !== 'PENDIENTE' || invitation.expires_at <= new Date()) throw new ConflictException('La invitación ya se utilizó o venció.');
      const changed = await tx.invitations.updateMany({ where: { id: invitation.id, status: 'PENDIENTE', expires_at: { gt: new Date() } }, data: { status: 'ACEPTADA' } });
      if (changed.count !== 1) throw new ConflictException('La invitación ya se utilizó o venció.');
      const linked = await tx.tickets.updateMany({ where: { id: invitation.ticket_id, beneficiary_user_id: null, beneficiary_email: { equals: user.email, mode: 'insensitive' } }, data: { beneficiary_user_id: BigInt(user.id), updated_at: new Date() } });
      if (linked.count !== 1) throw new ConflictException('La entrada ya tiene beneficiario o el correo no coincide.');
      return { message: 'La entrada fue reclamada y vinculada a tu cuenta.' };
    });
  }
}
