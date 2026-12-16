import { ForbiddenException } from '@nestjs/common';
import type { PrismaService } from '../prisma/prisma.service';

/** Forma de `request.user` producida por `AuthService.buildSession`; solo se tipan los campos usados para autorizar. */
export type SessionUser = { user: { id: string; globalRole: string } };

export type SupervisorScope = 'ACCESOS' | 'MANILLAS';

/** `AMBOS` habilita los dos puestos de supervisión. */
export const scopesGranting = (scope: SupervisorScope) => [scope, 'AMBOS'];

export const isAdmin = (session: SessionUser | undefined) => session?.user?.globalRole === 'ADMIN';

/**
 * Devuelve la asignación de supervisor activa que autoriza a `session` en `eventId`.
 * Siempre consulta la base: la sesión solo orienta a la UI y puede estar desactualizada.
 * Para administración global devuelve `null`, porque actúa sin asignación de evento.
 */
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
