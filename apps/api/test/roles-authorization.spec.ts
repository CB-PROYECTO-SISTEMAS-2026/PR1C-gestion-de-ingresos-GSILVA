import type { ExecutionContext } from '@nestjs/common';
import { RolesGuard } from '../src/common/roles.guard';

describe('RolesGuard', () => {
  const guardFor = (user: unknown) => {
    const reflector = { getAllAndOverride: jest.fn(() => ['SUPERVISOR']) };
    const guard = new RolesGuard(reflector as never);
    const context = {
      getHandler: () => () => undefined,
      getClass: () => class TestController {},
      switchToHttp: () => ({ getRequest: () => ({ user }) }),
    } as unknown as ExecutionContext;
    return guard.canActivate(context);
  };

  it('permite el rol operativo asignado', () => {
    expect(guardFor({ currentAssignment: { role: 'SUPERVISOR' } })).toBe(true);
  });

  it('rechaza un rol operativo distinto', () => {
    expect(guardFor({ currentAssignment: { role: 'HELPER' } })).toBe(false);
  });

  it('permite al administrador global', () => {
    expect(guardFor({ user: { globalRole: 'ADMIN' } })).toBe(true);
  });
});
