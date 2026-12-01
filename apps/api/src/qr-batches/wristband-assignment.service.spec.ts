import { ConflictException, ForbiddenException } from '@nestjs/common';
import { WristbandAssignmentService } from './wristband-assignment.service';

describe('WristbandAssignmentService', () => {
  const session = { user: { id: '9' } };
  const assignment = { findFirst: jest.fn().mockResolvedValue({ id: 12n }) };
  const tx: any = {
    $queryRaw: jest.fn(),
    tickets: { findFirst: jest.fn().mockResolvedValue({ id: 45n, beneficiary_user_id: 17n, access_credentials: [] }) },
    access_credentials: {
      findFirst: jest.fn().mockResolvedValue({ id: 71n }),
      updateMany: jest.fn().mockResolvedValue({ count: 1 }),
    },
    credential_assignments: { create: jest.fn().mockResolvedValue({ id: 2n }) },
  };
  const prisma: any = { event_assignments: assignment, $transaction: jest.fn((fn) => fn(tx)) };
  const service = new WristbandAssignmentService(prisma);

  beforeEach(() => { jest.clearAllMocks(); assignment.findFirst.mockResolvedValue({ id: 12n }); tx.tickets.findFirst.mockResolvedValue({ id: 45n, beneficiary_user_id: 17n, access_credentials: [] }); tx.access_credentials.findFirst.mockResolvedValue({ id: 71n }); tx.access_credentials.updateMany.mockResolvedValue({ count: 1 }); });

  it('requires an active wristband supervisor assignment', async () => {
    assignment.findFirst.mockResolvedValue(null);
    await expect(service.search(session, 3n, 'Ana')).rejects.toBeInstanceOf(ForbiddenException);
  });

  it('assigns an available physical QR to the approved ticket beneficiary', async () => {
    await expect(service.assign(session, 3n, 45n, 'UMA-QR-TOKEN')).resolves.toMatchObject({ ticketId: '45', credentialId: '71', status: 'ASIGNADO' });
    expect(tx.credential_assignments.create).toHaveBeenCalledWith({ data: { credential_id: 71n, ticket_id: 45n, user_id: 17n, assigned_by: 9n } });
  });

  it('rejects a QR claimed concurrently by another supervisor', async () => {
    tx.access_credentials.updateMany.mockResolvedValue({ count: 0 });
    await expect(service.assign(session, 3n, 45n, 'UMA-QR-TOKEN')).rejects.toBeInstanceOf(ConflictException);
    expect(tx.credential_assignments.create).not.toHaveBeenCalled();
  });

  it('replaces a wristband while preserving the ticket and linking the old credential', async () => {
    tx.tickets.findFirst.mockResolvedValue({ id: 45n, beneficiary_user_id: 17n, access_credentials: [{ id: 70n, public_code: 'OLD-QR' }] });
    tx.access_credentials.findFirst.mockResolvedValue({ id: 71n, public_code: 'NEW-QR' });
    await expect(service.replace(session, 3n, 45n, 'NEW-QR')).resolves.toMatchObject({ ticketId: '45', previousCredentialId: '70', previousCode: 'OLD-QR', publicCode: 'NEW-QR', status: 'ASIGNADO' });
    expect(tx.credential_assignments.create).toHaveBeenCalledWith({ data: { credential_id: 71n, ticket_id: 45n, user_id: 17n, assigned_by: 9n, previous_credential_id: 70n, reason: 'Reposición de manilla' } });
    expect(tx.access_credentials.updateMany).toHaveBeenLastCalledWith({ where: { id: 70n, event_id: 3n, status: { in: ['ASIGNADO', 'ACTIVO'] }, ticket_id: 45n }, data: { status: 'INVALIDADO' } });
  });
});
