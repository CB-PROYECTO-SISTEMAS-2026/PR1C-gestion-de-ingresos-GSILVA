import { AssignmentsService } from './assignments.service';

describe('AssignmentsService event-scoped assignments', () => {
  function setup() {
    const assignmentCreate = jest.fn().mockImplementation(async ({ data }) => ({ id: 20n, ...data }));
    const prisma = {
      users: { findUnique: jest.fn().mockResolvedValue({ id: 4n }), update: jest.fn() },
      events: { findUnique: jest.fn().mockImplementation(async ({ where }) => ({ id: where.id })) },
      event_assignments: { create: assignmentCreate },
    };
    return { service: new AssignmentsService(prisma as never), prisma, assignmentCreate };
  }

  it('creates separate event assignments without changing the global user role', async () => {
    const { service, prisma, assignmentCreate } = setup();

    await service.createForEvent({ userId: '4', eventId: '30', role: 'SUPERVISOR', scope: 'ACCESOS' } as never);
    await service.createForEvent({ userId: '4', eventId: '31', role: 'HELPER' } as never);

    expect(assignmentCreate).toHaveBeenNthCalledWith(1, expect.objectContaining({
      data: expect.objectContaining({ user_id: 4n, event_id: 30n, role: 'SUPERVISOR', scope: 'ACCESOS', status: 'ACTIVA' }),
    }));
    expect(assignmentCreate).toHaveBeenNthCalledWith(2, expect.objectContaining({
      data: expect.objectContaining({ user_id: 4n, event_id: 31n, role: 'HELPER', scope: null, status: 'ACTIVA' }),
    }));
    expect(prisma.users.update).not.toHaveBeenCalled();
  });

  it('requires a supervisor specialization and rejects it for other roles', async () => {
    const { service } = setup();

    await expect(service.createForEvent({ userId: '4', eventId: '30', role: 'SUPERVISOR' } as never))
      .rejects.toThrow('Selecciona la especialidad del supervisor.');
    await expect(service.createForEvent({ userId: '4', eventId: '30', role: 'HELPER', scope: 'ACCESOS' } as never))
      .rejects.toThrow('La especialidad solo corresponde al rol Supervisor.');
  });
});
