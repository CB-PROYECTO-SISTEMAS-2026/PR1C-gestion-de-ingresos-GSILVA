export type AccessAction = 'ENTRY' | 'EXIT';
export type Presence = 'FUERA' | 'DENTRO';

export type DenialCode =
  | 'QR_INVALIDO'
  | 'QR_EVENTO_INCORRECTO'
  | 'CREDENCIAL_INVALIDADA'
  | 'CREDENCIAL_NO_ASIGNADA'
  | 'ENTRADA_NO_VALIDA'
  | 'ENTRADA_SIN_TITULAR'
  | 'CUENTA_INACTIVA'
  | 'EVENTO_CERRADO'
  | 'YA_DENTRO'
  | 'NO_DENTRO'
  | 'DIA_NO_AUTORIZADO'
  | 'DIA_CANCELADO'
  | 'DIA_NO_VIGENTE'
  | 'PERFIL_INCOMPLETO';

export type Denial = { code: DenialCode; message: string };

/** Datos mínimos de una credencial leída por token; `null` cuando el token no existe. */
export type CredentialContext = {
  eventId: bigint;
  status: string;
  ticket: {
    eventId: bigint;
    status: string;
    orderStatus: string;
    beneficiaryUserId: bigint | null;
    userStatus: string | null;
    /** false si el titular no tiene CI o fotografía: no se puede verificar su identidad. */
    identityComplete?: boolean;
  } | null;
  /** Estado efectivo del evento (ver `effectiveEventStatus`). */
  eventStatus: string;
};

const messages: Record<DenialCode, string> = {
  QR_INVALIDO: 'QR no reconocido: no corresponde a ninguna credencial emitida.',
  QR_EVENTO_INCORRECTO: 'La credencial pertenece a otro evento.',
  CREDENCIAL_INVALIDADA: 'La credencial fue invalidada y no puede volver a usarse.',
  CREDENCIAL_NO_ASIGNADA: 'La credencial aún no está asignada a ninguna entrada.',
  ENTRADA_NO_VALIDA: 'La entrada asociada no está aprobada o fue cancelada.',
  ENTRADA_SIN_TITULAR: 'La entrada aún no fue reclamada por una cuenta con fotografía; no se puede verificar la identidad.',
  CUENTA_INACTIVA: 'La cuenta del titular no está activa.',
  EVENTO_CERRADO: 'El evento está finalizado o cancelado: no admite nuevos ingresos.',
  YA_DENTRO: 'Acceso denegado: el usuario ya se encuentra dentro del evento.',
  NO_DENTRO: 'Salida denegada: el usuario no se encuentra actualmente dentro del evento.',
  DIA_NO_AUTORIZADO: 'Acceso denegado: la entrada no incluye esta jornada del evento.',
  DIA_CANCELADO: 'La jornada seleccionada fue cancelada.',
  DIA_NO_VIGENTE: 'Solo se registran movimientos de la jornada en curso.',
  PERFIL_INCOMPLETO: 'El titular no tiene CI o fotografía registrados; no se puede verificar su identidad.',
};

export const deny = (code: DenialCode): Denial => ({ code, message: messages[code] });

/**
 * Reglas sobre la credencial y su entrada, independientes del estado de presencia.
 * El orden importa: primero se descarta lo que no pertenece al evento, para no revelar datos ajenos.
 */
export function evaluateCredential(credential: CredentialContext | null, eventId: bigint, action?: AccessAction): Denial | null {
  if (!credential) return deny('QR_INVALIDO');
  if (credential.eventId !== eventId) return deny('QR_EVENTO_INCORRECTO');
  if (credential.ticket && credential.ticket.eventId !== eventId) return deny('QR_EVENTO_INCORRECTO');
  if (['INVALIDADO', 'ANULADO'].includes(credential.status)) return deny('CREDENCIAL_INVALIDADA');
  if (credential.status !== 'ACTIVO' || !credential.ticket) return deny('CREDENCIAL_NO_ASIGNADA');
  // Con el evento finalizado solo se registran salidas de quienes siguen dentro; cancelado no admite movimientos.
  if (credential.eventStatus === 'CANCELADO' || (credential.eventStatus === 'FINALIZADO' && action !== 'EXIT')) return deny('EVENTO_CERRADO');
  if (credential.ticket.status !== 'VALIDA' || credential.ticket.orderStatus !== 'APROBADA') return deny('ENTRADA_NO_VALIDA');
  if (!credential.ticket.beneficiaryUserId) return deny('ENTRADA_SIN_TITULAR');
  if (credential.ticket.userStatus !== 'ACTIVE') return deny('CUENTA_INACTIVA');
  if (credential.ticket.identityComplete === false) return deny('PERFIL_INCOMPLETO');
  return null;
}

/** ENTRADA solo desde FUERA y SALIDA solo desde DENTRO; así se permite reingreso pero nunca dos movimientos iguales seguidos. */
export function evaluatePresence(action: AccessAction, presence: Presence): Denial | null {
  if (action === 'ENTRY' && presence === 'DENTRO') return deny('YA_DENTRO');
  if (action === 'EXIT' && presence !== 'DENTRO') return deny('NO_DENTRO');
  return null;
}

export const nextPresence = (action: AccessAction): Presence => action === 'ENTRY' ? 'DENTRO' : 'FUERA';

/** Nombre de la acción de auditoría para cada resultado. */
export function auditActionFor(action: AccessAction, denial: Denial | null) {
  if (!denial) return action === 'ENTRY' ? 'ENTRADA_CONFIRMADA' : 'SALIDA_CONFIRMADA';
  if (denial.code === 'QR_INVALIDO' || denial.code === 'QR_EVENTO_INCORRECTO') return denial.code;
  return action === 'ENTRY' ? 'ENTRADA_RECHAZADA' : 'SALIDA_RECHAZADA';
}
