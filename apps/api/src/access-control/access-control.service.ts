import { BadRequestException, ForbiddenException, Injectable } from '@nestjs/common';
import { createHash } from 'node:crypto';
import { PrismaService } from '../prisma/prisma.service';
import { serialize } from '../common/serialize';

@Injectable()
export class AccessControlService {
  constructor(private readonly prisma: PrismaService) {}

  private async assertAccessSupervisor(session: any, eventId: bigint) {
    const supervisorId = BigInt(session?.user?.id ?? 0);
    if (!supervisorId) throw new ForbiddenException('Inicia sesión para continuar.');
    const assignment = await this.prisma.event_assignments.findFirst({
      where: { user_id: supervisorId, event_id: eventId, role: 'SUPERVISOR', scope: { in: ['ACCESOS', 'AMBOS'] }, status: 'ACTIVA', start_date: { lte: new Date() }, OR: [{ end_date: null }, { end_date: { gt: new Date() } }] },
      select: { id: true },
    });
    if (!assignment) throw new ForbiddenException('Necesitas una asignación activa de Supervisor de Accesos para este evento.');
    return supervisorId;
  }

  async transition(session: any, eventId: bigint, token: string, action: 'ENTRY' | 'EXIT') {
    const supervisorId = await this.assertAccessSupervisor(session, eventId);
    const normalized = token.trim();
    if (!normalized) throw new BadRequestException('Escanea el QR de la entrada.');
    return serialize(await this.prisma.$transaction(async (tx) => {
      const credential = await tx.access_credentials.findFirst({
        where: { event_id: eventId, token_hash: createHash('sha256').update(normalized).digest('hex'), type: { in: ['PHYSICAL', 'VIRTUAL'] }, status: { in: ['ASIGNADO', 'ACTIVO'] } },
        select: { id: true, public_code: true, tickets: { select: { id: true, event_id: true, status: true, beneficiary_user_id: true, users: { select: { id: true, first_name: true, last_name: true, document_number: true, media_assets_users_profile_photo_asset_idTomedia_assets: { select: { url: true } } } } } } },
      });
      const ticket = credential?.tickets;
      const user = ticket?.users;
      if (!credential || !ticket || ticket.event_id !== eventId || ticket.status !== 'APROBADO' || !ticket.beneficiary_user_id || !user) throw new BadRequestException('QR inválido o sin una entrada aprobada para este evento.');
      await tx.$queryRaw`SELECT id FROM users WHERE id = ${user.id} FOR UPDATE`;
      const state = await tx.event_attendee_state.findUnique({ where: { event_id_user_id: { event_id: eventId, user_id: user.id } }, select: { presence_status: true } });
      const allowed = action === 'ENTRY' ? state?.presence_status !== 'DENTRO' : state?.presence_status === 'DENTRO';
      const nextState = action === 'ENTRY' ? 'DENTRO' : 'FUERA';
      const reason = allowed ? null : action === 'ENTRY' ? 'La persona ya se encuentra dentro.' : 'La persona no figura dentro del evento.';
      if (allowed) await tx.event_attendee_state.upsert({
        where: { event_id_user_id: { event_id: eventId, user_id: user.id } },
        create: { event_id: eventId, user_id: user.id, presence_status: nextState },
        update: { presence_status: nextState, updated_at: new Date() },
      });
      const log = await tx.access_logs.create({ data: { event_id: eventId, user_id: user.id, credential_id: credential.id, supervisor_id: supervisorId, action, result: allowed ? 'AUTORIZADO' : 'RECHAZADO', reason }, select: { id: true, created_at: true } });
      return { authorized: allowed, action, presenceStatus: allowed ? nextState : state?.presence_status ?? 'FUERA', reason, credential: { id: credential.id, publicCode: credential.public_code }, user: { id: user.id, firstName: user.first_name, lastName: user.last_name, documentNumber: user.document_number, photoUrl: user.media_assets_users_profile_photo_asset_idTomedia_assets?.url ?? null }, log };
    }, { timeout: 30000 }));
  }
}
