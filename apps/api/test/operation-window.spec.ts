import { ConflictException, ForbiddenException } from '@nestjs/common';
import { assertEventAllows, effectiveEventStatus, formatOperationDate, operationWindows, requireOperation, windowMessage, windowStatus, type WindowDay } from '../src/common/operation-window';

// Horas de Bolivia (UTC−4) escritas como ISO con offset para que la prueba no dependa de la zona de la máquina.
const at = (local: string) => new Date(`${local}:00-04:00`);
const day = (id: number, start: string, end: string, status = 'ACTIVO'): WindowDay => ({ id: BigInt(id), name: `Día ${id}`, day_date: new Date(`${start.slice(0, 10)}T00:00:00Z`), start_at: at(start), end_at: at(end), status });

describe('ventanas operativas', () => {
  // Neon Pulse: 12/11 18:00 → 13/11 02:00
  const neon = [day(1, '2026-11-12T18:00', '2026-11-13T02:00')];

  it('recargador: se habilita 1 h antes y cierra 1 h después; antes muestra cuándo empieza', () => {
    const windows = operationWindows({ role: 'RECARGADOR', scope: null, active_from: null, active_until: null }, neon)!;
    expect(windows).toHaveLength(1);
    expect(windows[0].from).toEqual(at('2026-11-12T17:00'));
    expect(windows[0].until).toEqual(at('2026-11-13T03:00'));
    const before = windowStatus(windows, at('2026-11-10T12:00'));
    expect(before.state).toBe('UPCOMING');
    expect(windowMessage(before)).toBe('Tus operaciones se habilitarán el 12/11/2026 a las 17:00.');
    expect(windowStatus(windows, at('2026-11-12T20:00')).state).toBe('ACTIVE');
    expect(windowStatus(windows, at('2026-11-13T03:30')).state).toBe('ENDED');
  });

  it('horario personalizado reemplaza al automático (ejemplo 12/11 16:00 → 13/11 03:00)', () => {
    const windows = operationWindows({ role: 'RECARGADOR', scope: null, active_from: at('2026-11-12T16:00'), active_until: at('2026-11-13T03:00') }, neon)!;
    expect(windows).toEqual([expect.objectContaining({ from: at('2026-11-12T16:00'), until: at('2026-11-13T03:00') })]);
    expect(windowMessage(windowStatus(windows, at('2026-11-10T09:00')))).toBe('Tus operaciones se habilitarán el 12/11/2026 a las 16:00.');
  });

  it('cada rol tiene su anticipación: manillas 3 h, accesos 1 h, devoluciones desde el inicio', () => {
    const manillas = operationWindows({ role: 'SUPERVISOR', scope: 'MANILLAS', active_from: null, active_until: null }, neon)!;
    const accesos = operationWindows({ role: 'SUPERVISOR', scope: 'ACCESOS', active_from: null, active_until: null }, neon)!;
    const refunds = operationWindows({ role: 'REFUND_OPERATOR', scope: null, active_from: null, active_until: null }, neon)!;
    expect(manillas[0].from).toEqual(at('2026-11-12T15:00'));
    expect(accesos[0].from).toEqual(at('2026-11-12T17:00'));
    expect(refunds[0].from).toEqual(at('2026-11-12T18:00'));
    expect(operationWindows({ role: 'BUSINESS_USER', scope: null, active_from: null, active_until: null }, neon)).toBeNull();
    expect(windowStatus(null).state).toBe('ALWAYS');
  });

  it('multidía: cubre solo los días asignados y no opera entre jornadas', () => {
    const festival = [day(1, '2026-11-12T18:00', '2026-11-13T02:00'), day(2, '2026-11-13T18:00', '2026-11-14T02:00'), day(3, '2026-11-14T18:00', '2026-11-15T02:00')];
    const juan = operationWindows({ role: 'RECARGADOR', scope: null, active_from: null, active_until: null, event_assignment_days: [{ event_day_id: 1n }, { event_day_id: 2n }] }, festival)!;
    expect(juan.map(w => w.dayId)).toEqual([1n, 2n]);
    expect(windowStatus(juan, at('2026-11-13T10:00')).state).toBe('UPCOMING');
    expect(windowStatus(juan, at('2026-11-14T20:00')).state).toBe('ENDED');
  });

  it('dos eventos el mismo día: cada asignación está activa solo en su horario', () => {
    const morning = operationWindows({ role: 'HELPER', scope: null, active_from: null, active_until: null }, [day(1, '2026-11-20T10:00', '2026-11-20T14:00')])!;
    const night = operationWindows({ role: 'HELPER', scope: null, active_from: null, active_until: null }, [day(2, '2026-11-20T18:00', '2026-11-20T23:00')])!;
    const noon = at('2026-11-20T12:00'), evening = at('2026-11-20T19:00');
    expect([windowStatus(morning, noon).state, windowStatus(night, noon).state]).toEqual(['ACTIVE', 'UPCOMING']);
    expect([windowStatus(morning, evening).state, windowStatus(night, evening).state]).toEqual(['ENDED', 'ACTIVE']);
  });

  it('formatea fechas en hora de Bolivia sin importar la zona del servidor', () => {
    expect(formatOperationDate(new Date('2026-11-12T20:00:00Z'))).toBe('12/11/2026 a las 16:00');
  });
});

describe('estado del evento', () => {
  const event = { status: 'PROGRAMADO', start_at: at('2026-11-12T18:00'), end_at: at('2026-11-13T02:00') };
  it('se interpreta por fecha y respeta cancelado y cierre anticipado', () => {
    expect(effectiveEventStatus(event, at('2026-11-12T10:00'))).toBe('PROGRAMADO');
    expect(effectiveEventStatus(event, at('2026-11-12T19:00'))).toBe('ACTIVO');
    expect(effectiveEventStatus(event, at('2026-11-13T05:00'))).toBe('FINALIZADO');
    expect(effectiveEventStatus({ ...event, status: 'CANCELADO' }, at('2026-11-12T19:00'))).toBe('CANCELADO');
    expect(effectiveEventStatus({ ...event, status: 'FINALIZADO' }, at('2026-11-12T19:00'))).toBe('FINALIZADO');
  });
  it('finalizado: sin ventas, recargas ni ingresos; sí salidas y devoluciones', () => {
    const after = at('2026-11-13T05:00');
    for (const kind of ['SALE', 'RECHARGE', 'ACCESS_ENTRY', 'WRISTBAND'] as const) expect(() => assertEventAllows(kind, event, after)).toThrow(ConflictException);
    expect(assertEventAllows('ACCESS_EXIT', event, after)).toBe('FINALIZADO');
    expect(assertEventAllows('REFUND', event, after)).toBe('FINALIZADO');
  });
  it('cancelado: solo devoluciones de saldo', () => {
    const cancelled = { ...event, status: 'CANCELADO' };
    expect(() => assertEventAllows('ACCESS_EXIT', cancelled)).toThrow('cancelado');
    expect(assertEventAllows('REFUND', cancelled)).toBe('CANCELADO');
  });
});

describe('requireOperation (autoridad del backend)', () => {
  const days = [{ id: 1n, name: 'Día 1', day_date: new Date('2026-11-12T00:00:00Z'), start_at: at('2026-11-12T18:00'), end_at: at('2026-11-13T02:00'), status: 'ACTIVO' }];
  const db = (assignments: object[], status = 'PROGRAMADO') => ({
    events: { findUnique: jest.fn().mockResolvedValue({ id: 5n, status, start_at: at('2026-11-12T18:00'), end_at: at('2026-11-13T02:00'), event_days: days }) },
    event_assignments: { findMany: jest.fn().mockResolvedValue(assignments) },
  }) as any;
  const recharger = { id: 9n, role: 'RECARGADOR', scope: null, active_from: null, active_until: null, event_assignment_days: [] };
  const request = (now: Date) => ({ userId: 3n, eventId: 5n, roles: ['RECARGADOR'], kind: 'RECHARGE' as const, deniedMessage: 'Sin asignación.', now });

  it('fuera de horario responde 403 con la hora de apertura aunque se llame al endpoint a mano', async () => {
    await expect(requireOperation(db([recharger]), request(at('2026-11-10T12:00')))).rejects.toMatchObject({ response: { code: 'FUERA_DE_HORARIO', message: 'Tus operaciones se habilitarán el 12/11/2026 a las 17:00.' } });
    await expect(requireOperation(db([recharger]), request(at('2026-11-10T12:00')))).rejects.toBeInstanceOf(ForbiddenException);
  });
  it('dentro de horario devuelve la asignación que autoriza', async () => {
    await expect(requireOperation(db([recharger]), request(at('2026-11-12T19:00')))).resolves.toMatchObject({ assignmentId: 9n });
  });
  it('sin asignación: 403; evento finalizado: 409 aunque la ventana siga abierta', async () => {
    await expect(requireOperation(db([]), request(at('2026-11-12T19:00')))).rejects.toMatchObject({ response: { code: 'SIN_ASIGNACION' } });
    await expect(requireOperation(db([recharger], 'FINALIZADO'), request(at('2026-11-13T02:30')))).rejects.toBeInstanceOf(ConflictException);
  });
});
