import { CanActivate, ForbiddenException, Injectable, UseGuards } from '@nestjs/common';
import type { ExecutionContext } from '@nestjs/common';

export const OPERATIONAL_EVENT_ROLES = ['ORGANIZER', 'SUPERVISOR', 'RECARGADOR', 'BUSINESS_USER', 'HELPER', 'REFUND_OPERATOR'] as const;

export type AccountCapabilities = {
  /** Mis compras, Mis entradas, compra de entradas y billetera. */
  attendeeModules: boolean;
};

/** Única definición de qué puede usar una cuenta; la sesión la expone y los guards la aplican. */
export function capabilitiesFor(globalRole: string, activeAssignments: { role: string }[]): AccountCapabilities {
  return { attendeeModules: globalRole !== 'ADMIN' && !activeAssignments.some(assignment => (OPERATIONAL_EVENT_ROLES as readonly string[]).includes(assignment.role)) };
}

@Injectable()
export class AttendeeModulesGuard implements CanActivate {
  canActivate(context: ExecutionContext) {
    const session = context.switchToHttp().getRequest().user as { capabilities?: AccountCapabilities } | undefined;
    if (!session?.capabilities?.attendeeModules) throw new ForbiddenException('Las cuentas operativas o administrativas no tienen acceso a compras, entradas ni billetera.');
    return true;
  }
}

/** Se aplica después de `JwtAuthGuard`, que construye la sesión con sus capacidades. */
export const AttendeeOnly = () => UseGuards(AttendeeModulesGuard);
