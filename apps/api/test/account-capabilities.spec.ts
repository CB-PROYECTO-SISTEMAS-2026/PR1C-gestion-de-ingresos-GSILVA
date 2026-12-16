import { ForbiddenException } from '@nestjs/common';
import { GUARDS_METADATA } from '@nestjs/common/constants';
import { AttendeeModulesGuard, capabilitiesFor } from '../src/common/account-capabilities';
import { CheckoutController } from '../src/checkout/checkout.controller';
import { CredentialsController } from '../src/credentials/credentials.controller';
import { AuthController } from '../src/auth/auth.controller';

const guardsOf = (controller: { prototype: object }, method: string) =>
  (Reflect.getMetadata(GUARDS_METADATA, (controller.prototype as Record<string, object>)[method]) ?? []) as unknown[];

const contextFor = (user: unknown) => ({ switchToHttp: () => ({ getRequest: () => ({ user }) }) }) as any;

describe('capacidades por rol', () => {
  it.each([
    ['admin global', 'ADMIN', []],
    ['organizador', 'USER', [{ role: 'ORGANIZER' }]],
    ['supervisor de accesos', 'USER', [{ role: 'SUPERVISOR' }]],
    ['supervisor de manillas', 'USER', [{ role: 'SUPERVISOR' }]],
    ['recargador', 'USER', [{ role: 'RECARGADOR' }]],
    ['devoluciones', 'USER', [{ role: 'REFUND_OPERATOR' }]],
    ['usuario de negocio', 'USER', [{ role: 'BUSINESS_USER' }]],
    ['ayudante', 'USER', [{ role: 'HELPER' }]],
    ['ayudante que además supervisa otro evento', 'USER', [{ role: 'HELPER' }, { role: 'SUPERVISOR' }]],
  ])('%s no tiene módulos de asistente', (_label, globalRole, assignments) => {
    expect(capabilitiesFor(globalRole, assignments).attendeeModules).toBe(false);
  });

  it('solo las cuentas sin asignaciones laborales conservan los módulos de asistente', () => {
    expect(capabilitiesFor('USER', []).attendeeModules).toBe(true);
    expect(capabilitiesFor('USER', [{ role: 'HELPER' }]).attendeeModules).toBe(false);
    expect(capabilitiesFor('ADMIN', []).attendeeModules).toBe(false);
  });

  it('la API rechaza el antiguo contexto personal de una cuenta de trabajo', async () => {
    const auth = new AuthController({ buildSession: jest.fn() } as any);
    await expect(auth.context({ assignmentId: 'attendee' }, { user: { id: '8', globalRole: 'USER' }, assignments: [{ id: '21' }] }, {} as any)).rejects.toThrow('La asignación no pertenece a tu cuenta.');
  });

  it('el guard rechaza cuentas operativas y sesiones sin capacidades', () => {
    const guard = new AttendeeModulesGuard();
    expect(guard.canActivate(contextFor({ capabilities: { attendeeModules: true } }))).toBe(true);
    expect(() => guard.canActivate(contextFor({ capabilities: { attendeeModules: false } }))).toThrow(ForbiddenException);
    expect(() => guard.canActivate(contextFor({}))).toThrow(ForbiddenException);
  });

  it('todos los endpoints de compras, entradas y credencial personal exigen el guard', () => {
    for (const method of ['availability', 'create', 'mine', 'tickets', 'get', 'cancel', 'resend', 'receipt']) {
      expect(guardsOf(CheckoutController, method)).toContain(AttendeeModulesGuard);
    }
    expect(guardsOf(CredentialsController, 'virtual')).toContain(AttendeeModulesGuard);
    // El guard de sesión debe ejecutarse antes para que el anónimo reciba 401 y no 403.
    expect(guardsOf(AuthController, 'claim').map(guard => (guard as { name: string }).name)).toEqual(['JwtAuthGuard', 'AttendeeModulesGuard']);
  });

  it('las operaciones administrativas de pagos no quedan bloqueadas para administración', () => {
    for (const method of ['pending', 'adminOrder', 'approve', 'reject']) {
      expect(guardsOf(CheckoutController, method)).not.toContain(AttendeeModulesGuard);
    }
  });
});
