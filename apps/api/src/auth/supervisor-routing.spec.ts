import { AuthService } from './auth.service';

describe('supervisor event scopes', () => {
  const start = new Date('2026-09-01T18:00:00.000Z');
  const end = new Date('2026-09-01T23:00:00.000Z');

  it.each([
    ['ACCESOS', '/supervisor/access'],
    ['MANILLAS', '/supervisor/wristbands'],
  ])('keeps the global user role while routing the %s assignment to its workspace', async (scope, homeRoute) => {
    const user = {
      id: 7n,
      first_name: 'Luis',
      last_name: 'Quispe',
      email: 'luis@example.com',
      document_number: '1234567',
      phone: '70000000',
      status: 'ACTIVE',
      global_role: 'USER',
      media_assets_users_profile_photo_asset_idTomedia_assets: null,
      event_assignments: [{
        id: 15n,
        role: 'SUPERVISOR',
        scope,
        status: 'ACTIVA',
        start_date: start,
        end_date: null,
        events: { id: 3n, name: 'Evento UMA', start_at: start, end_at: end, location: 'Cochabamba', status: 'PROGRAMADO', access_mode: 'PHYSICAL_WRISTBAND' },
      }],
    };
    const prisma = { users: { findUnique: jest.fn().mockResolvedValue(user) } };
    const service = new AuthService(prisma as never, {} as never, {} as never, {} as never);

    const session = await service.buildSession(user.id);

    expect(session.user.globalRole).toBe('USER');
    expect(session.currentAssignment?.role).toBe('SUPERVISOR');
    expect(session.currentAssignment?.scope).toBe(scope);
    expect(session.homeRoute).toBe(homeRoute);
  });
});
