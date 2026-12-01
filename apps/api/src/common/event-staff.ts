import { ForbiddenException } from '@nestjs/common';
import type { PrismaService } from '../prisma/prisma.service';

export type SessionUser = { user: { id: string; globalRole: string } };
export type SupervisorScope = 'ACCESOS' | 'MANILLAS';
export const scopesGranting = (scope: SupervisorScope) => [scope, 'AMBOS'];
export const isAdmin = (session: SessionUser | undefined) => session?.user?.globalRole === 'ADMIN';

export async function requireSupervisor(prisma: PrismaService, session: SessionUser, eventId: bigint, scope: SupervisorScope, message: string) {
  if (isAdmin(session)) return null;
  const now = new Date();
  const assignment = await prisma.event_assignments.findFirst({
    where: {
      user_id: BigInt(session.user.id), event_id: eventId, role: 'SUPERVISOR', status: 'ACTIVA',
      scope: { in: scopesGranting(scope) }, start_date: { lte: now }, OR: [{ end_date: null }, { end_date: { gt: now } }],
    },
    select: { id: true },
  });
  if (!assignment) throw new ForbiddenException(message);
  return assignment.id;
}
