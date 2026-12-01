import { ForbiddenException, NotFoundException } from '@nestjs/common';
import { AccessHistoryService } from './access-history.service';

describe('AccessHistoryService', () => {
  const event = { id: 3n };
  const eventLookup = { findUnique: jest.fn().mockResolvedValue(event) };
  const assignments = { findFirst: jest.fn().mockResolvedValue({ id: 12n }) };
  const rows = [{ id: 99n, event_id: 3n, action: 'ENTRY', result: 'RECHAZADO', reason: 'QR inválido', created_at: new Date('2026-12-01T12:00:00Z'), users_access_logs_user_idTousers: { id: 4n, first_name: 'Ana', last_name: 'Quispe', document_number: '123' }, users_access_logs_supervisor_idTousers: { id: 8n, first_name: 'Luis', last_name: 'Paz' }, access_credentials: { id: 7n, public_code: 'E3-001', status: 'ACTIVO' } }];
  const accessLogs = { findMany: jest.fn().mockResolvedValue(rows) };
  const service = new AccessHistoryService({ events: eventLookup, event_assignments: assignments, access_logs: accessLogs } as any);

  beforeEach(() => { jest.clearAllMocks(); eventLookup.findUnique.mockResolvedValue(event); assignments.findFirst.mockResolvedValue({ id: 12n }); accessLogs.findMany.mockResolvedValue(rows); });

  it('returns the event logs with user, QR, supervisor, result and reason sorted newest first', async () => {
    await expect(service.list({ user: { id: '8', globalRole: 'ADMIN' } }, 3n)).resolves.toMatchObject([{ id: '99', eventId: '3', user: { first_name: 'Ana' }, qr: { public_code: 'E3-001' }, supervisor: { first_name: 'Luis' }, action: 'ENTRY', result: 'RECHAZADO', reason: 'QR inválido' }]);
    expect(accessLogs.findMany).toHaveBeenCalledWith(expect.objectContaining({ where: { event_id: 3n }, orderBy: [{ created_at: 'desc' }, { id: 'desc' }], take: 500 }));
  });

  it('allows an active supervisor assigned to access in the event', async () => {
    await service.list({ user: { id: '8', globalRole: 'USER' } }, 3n);
    expect(assignments.findFirst).toHaveBeenCalledWith(expect.objectContaining({ where: expect.objectContaining({ user_id: 8n, event_id: 3n, scope: { in: ['ACCESOS', 'AMBOS'] } }) }));
  });

  it('denies a user without admin privileges or an active access assignment', async () => {
    assignments.findFirst.mockResolvedValue(null);
    await expect(service.list({ user: { id: '8', globalRole: 'USER' } }, 3n)).rejects.toBeInstanceOf(ForbiddenException);
  });

  it('reports an unknown event before querying its logs', async () => {
    eventLookup.findUnique.mockResolvedValue(null);
    await expect(service.list({ user: { id: '8', globalRole: 'ADMIN' } }, 3n)).rejects.toBeInstanceOf(NotFoundException);
    expect(accessLogs.findMany).not.toHaveBeenCalled();
  });
});
