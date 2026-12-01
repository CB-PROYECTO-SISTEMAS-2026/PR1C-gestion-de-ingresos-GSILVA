import { BadRequestException, ForbiddenException } from '@nestjs/common';
import { createHash } from 'node:crypto';
import { EntryScanService } from './entry-scan.service';

describe('EntryScanService', () => {
  const session = { user: { id: '8' } };
  const assignment = { findFirst: jest.fn().mockResolvedValue({ id: 5n }) };
  const user = { id: 17n, first_name: 'Ana', last_name: 'Quispe', document_number: '123', media_assets_users_profile_photo_asset_idTomedia_assets: { url: 'https://img.test/photo.jpg' } };
  const credential = { id: 71n, public_code: 'E3-001', status: 'ASIGNADO', ticket_id: 45n, tickets: { id: 45n, event_id: 3n, status: 'APROBADO', beneficiary_user_id: 17n, users: user } };
  let tx: any;
  let service: EntryScanService;
  beforeEach(() => {
    tx = { $queryRaw: jest.fn(), access_credentials: { findFirst: jest.fn().mockResolvedValue(credential) }, event_attendee_state: { findUnique: jest.fn().mockResolvedValue(null), upsert: jest.fn() }, access_logs: { create: jest.fn().mockResolvedValue({ id: 90n, created_at: new Date('2026-12-01T12:00:00Z') }) } };
    service = new EntryScanService({ event_assignments: assignment, $transaction: jest.fn((fn: any) => fn(tx)) } as any);
    jest.clearAllMocks(); assignment.findFirst.mockResolvedValue({ id: 5n }); tx.access_credentials.findFirst.mockResolvedValue(credential); tx.event_attendee_state.findUnique.mockResolvedValue(null);
  });

  it('validates the QR token for the event and registers ENTRY with attendee identity', async () => {
    await expect(service.entry(session, 3n, 'secret-qr')).resolves.toMatchObject({ authorized: true, action: 'ENTRY', presenceStatus: 'DENTRO', user: { firstName: 'Ana', lastName: 'Quispe', photoUrl: 'https://img.test/photo.jpg' } });
    expect(tx.access_credentials.findFirst).toHaveBeenCalledWith(expect.objectContaining({ where: expect.objectContaining({ event_id: 3n, token_hash: createHash('sha256').update('secret-qr').digest('hex') }) }));
    expect(tx.event_attendee_state.upsert).toHaveBeenCalledWith(expect.objectContaining({ create: { event_id: 3n, user_id: 17n, presence_status: 'DENTRO' } }));
    expect(tx.$queryRaw).toHaveBeenCalled();
    expect(tx.access_logs.create).toHaveBeenCalledWith(expect.objectContaining({ data: expect.objectContaining({ event_id: 3n, user_id: 17n, credential_id: 71n, supervisor_id: 8n, action: 'ENTRY', result: 'AUTORIZADO' }) }));
  });

  it('requires an active access-supervisor assignment', async () => {
    assignment.findFirst.mockResolvedValue(null);
    await expect(service.entry(session, 3n, 'secret-qr')).rejects.toBeInstanceOf(ForbiddenException);
  });

  it('rejects a credential without a ticket for the selected event', async () => {
    tx.access_credentials.findFirst.mockResolvedValue(null);
    await expect(service.entry(session, 3n, 'bad-token')).rejects.toBeInstanceOf(BadRequestException);
    expect(tx.event_attendee_state.upsert).not.toHaveBeenCalled();
  });

  it('records a second ENTRY as rejected when attendee is already inside', async () => {
    tx.event_attendee_state.findUnique.mockResolvedValue({ presence_status: 'DENTRO' });
    await expect(service.entry(session, 3n, 'secret-qr')).resolves.toMatchObject({ authorized: false, reason: 'La persona ya se encuentra dentro.' });
    expect(tx.event_attendee_state.upsert).not.toHaveBeenCalled();
    expect(tx.access_logs.create).toHaveBeenCalledWith(expect.objectContaining({ data: expect.objectContaining({ action: 'ENTRY', result: 'RECHAZADO' }) }));
  });
});
