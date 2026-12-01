import { ExecutionContext } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { RolesGuard } from './roles.guard';

describe('RolesGuard', () => {
  const handler = () => undefined;
  const controller = class {};

  function guardFor(roles: string[] | undefined, user?: unknown) {
    const reflector = { getAllAndOverride: jest.fn().mockReturnValue(roles) } as unknown as Reflector;
    const context = {
      getHandler: () => handler,
      getClass: () => controller,
      switchToHttp: () => ({ getRequest: () => ({ user }) }),
    } as unknown as ExecutionContext;
    return new RolesGuard(reflector).canActivate(context);
  }

  it('allows routes that do not declare role requirements', () => {
    expect(guardFor(undefined)).toBe(true);
  });

  it('allows an administrator to access role-protected resources', () => {
    expect(guardFor(['SUPERVISOR'], { user: { globalRole: 'ADMIN' }, currentAssignment: null })).toBe(true);
  });

  it('allows an assigned user only when the event role matches', () => {
    expect(guardFor(['SUPERVISOR', 'HELPER'], { user: { globalRole: 'USER' }, currentAssignment: { role: 'SUPERVISOR' } })).toBe(true);
    expect(guardFor(['SUPERVISOR'], { user: { globalRole: 'USER' }, currentAssignment: { role: 'HELPER' } })).toBe(false);
  });

  it('denies users without an assigned operational role', () => {
    expect(guardFor(['SUPERVISOR'], { user: { globalRole: 'USER' }, currentAssignment: null })).toBe(false);
  });
});
