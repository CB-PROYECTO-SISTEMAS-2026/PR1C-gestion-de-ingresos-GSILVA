import { ForbiddenException } from '@nestjs/common';
import { AccessControlService } from './access-control.service';

describe('AccessControlService', () => {
  const session = { user: { id: '8' } };
  const assignment = { findFirst: jest.fn().mockResolvedValue({ id: 5n }) };
  const credential = { id: 71n, public_code: 'E3-001', tickets: { id: 45n, event_id: 3n, status: 'APROBADO', beneficiary_user_id: 17n, users: { id: 17n, first_name: 'Ana', last_name: 'Quispe', document_number: '123', media_assets_users_profile_photo_asset_idTomedia_assets: { url: 'https://img.test/photo.jpg' } } } };
  let tx: any;
  let state: string | null;
  let service: AccessControlService;

  beforeEach(() => {
    state = 'FUERA';
    tx = {
      $queryRaw: jest.fn(),
      access_credentials: { findFirst: jest.fn().mockResolvedValue(credential) },
      event_attendee_state: {
        findUnique: jest.fn(() => state ? { presence_status: state } : null),
        upsert: jest.fn(({ create, update }) => { state = create.presence_status || update.presence_status; }),
      },
      access_logs: { create: jest.fn(({ data }) => ({ id: 90n, created_at: new Date('2026-12-01T12:00:00Z'), ...data })) },
    };
    service = new AccessControlService({ event_assignments: assignment, $transaction: jest.fn((fn: any) => fn(tx)) } as any);
    jest.clearAllMocks(); assignment.findFirst.mockResolvedValue({ id: 5n });
  });

  it('supports ENTRY, EXIT, then reentry while preserving state and log history', async () => {
    await expect(service.transition(session, 3n, 'token', 'ENTRY')).resolves.toMatchObject({ authorized: true, action: 'ENTRY', presenceStatus: 'DENTRO' });
    await expect(service.transition(session, 3n, 'token', 'EXIT')).resolves.toMatchObject({ authorized: true, action: 'EXIT', presenceStatus: 'FUERA' });
    await expect(service.transition(session, 3n, 'token', 'ENTRY')).resolves.toMatchObject({ authorized: true, action: 'ENTRY', presenceStatus: 'DENTRO' });
    expect(tx.access_logs.create).toHaveBeenCalledTimes(3);
    expect(tx.$queryRaw).toHaveBeenCalledTimes(3);
  });

  it('rejects an EXIT when the attendee is already outside and keeps the state', async () => {
    await expect(service.transition(session, 3n, 'token', 'EXIT')).resolves.toMatchObject({ authorized: false, action: 'EXIT', presenceStatus: 'FUERA', reason: 'La persona no figura dentro del evento.' });
    expect(tx.event_attendee_state.upsert).not.toHaveBeenCalled();
    expect(tx.access_logs.create).toHaveBeenCalledWith(expect.objectContaining({ data: expect.objectContaining({ action: 'EXIT', result: 'RECHAZADO' }) }));
  });

  it('requires an active access supervisor assignment', async () => {
    assignment.findFirst.mockResolvedValue(null);
    await expect(service.transition(session, 3n, 'token', 'ENTRY')).rejects.toBeInstanceOf(ForbiddenException);
  });
});
