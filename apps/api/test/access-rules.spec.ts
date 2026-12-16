import { auditActionFor, evaluateCredential, evaluatePresence, type CredentialContext } from '../src/access-control/access-rules';

const valid: CredentialContext = {
  eventId: 3n, status: 'ACTIVO', eventStatus: 'ACTIVO',
  ticket: { eventId: 3n, status: 'VALIDA', orderStatus: 'APROBADA', beneficiaryUserId: 5n, userStatus: 'ACTIVE' },
};
const code = (context: CredentialContext | null) => evaluateCredential(context, 3n)?.code ?? null;

describe('reglas de control de acceso', () => {
  it('acepta una credencial activa de una entrada aprobada y reclamada del mismo evento', () => {
    expect(code(valid)).toBeNull();
  });

  it('rechaza cada condición inválida con su código', () => {
    expect(code(null)).toBe('QR_INVALIDO');
    expect(code({ ...valid, eventId: 4n })).toBe('QR_EVENTO_INCORRECTO');
    expect(code({ ...valid, ticket: { ...valid.ticket!, eventId: 4n } })).toBe('QR_EVENTO_INCORRECTO');
    expect(code({ ...valid, status: 'INVALIDADO' })).toBe('CREDENCIAL_INVALIDADA');
    expect(code({ ...valid, status: 'ANULADO' })).toBe('CREDENCIAL_INVALIDADA');
    expect(code({ ...valid, status: 'DISPONIBLE', ticket: null })).toBe('CREDENCIAL_NO_ASIGNADA');
    expect(code({ ...valid, eventStatus: 'CANCELADO' })).toBe('EVENTO_CERRADO');
    expect(code({ ...valid, ticket: { ...valid.ticket!, orderStatus: 'PENDIENTE_APROBACION' } })).toBe('ENTRADA_NO_VALIDA');
    expect(code({ ...valid, ticket: { ...valid.ticket!, status: 'CANCELADA' } })).toBe('ENTRADA_NO_VALIDA');
    expect(code({ ...valid, ticket: { ...valid.ticket!, beneficiaryUserId: null, userStatus: null } })).toBe('ENTRADA_SIN_TITULAR');
    expect(code({ ...valid, ticket: { ...valid.ticket!, userStatus: 'INACTIVE' } })).toBe('CUENTA_INACTIVA');
  });

  it('prioriza el evento ajeno sobre cualquier otro estado para no filtrar información', () => {
    expect(code({ ...valid, eventId: 4n, status: 'INVALIDADO' })).toBe('QR_EVENTO_INCORRECTO');
  });

  it('permite reingreso pero nunca dos movimientos iguales seguidos', () => {
    expect(evaluatePresence('ENTRY', 'FUERA')).toBeNull();
    expect(evaluatePresence('ENTRY', 'DENTRO')?.message).toBe('Acceso denegado: el usuario ya se encuentra dentro del evento.');
    expect(evaluatePresence('EXIT', 'DENTRO')).toBeNull();
    expect(evaluatePresence('EXIT', 'FUERA')?.message).toBe('Salida denegada: el usuario no se encuentra actualmente dentro del evento.');
  });

  it('nombra la acción de auditoría según el resultado', () => {
    expect(auditActionFor('ENTRY', null)).toBe('ENTRADA_CONFIRMADA');
    expect(auditActionFor('EXIT', null)).toBe('SALIDA_CONFIRMADA');
    expect(auditActionFor('EXIT', evaluatePresence('EXIT', 'FUERA'))).toBe('SALIDA_RECHAZADA');
    expect(auditActionFor('ENTRY', evaluateCredential(null, 3n))).toBe('QR_INVALIDO');
  });
});
