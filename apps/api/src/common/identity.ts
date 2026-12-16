import { BadRequestException, ConflictException } from '@nestjs/common';
import { Prisma } from '@prisma/client';

/**
 * CI boliviano y documentos extranjeros. Se aceptan complemento (`1234567-1A`), extensión (`1234567 LP`)
 * y prefijo de extranjero (`E-1234567`) sin imponer un formato rígido: basta con 5–20 caracteres
 * alfanuméricos, espacios o guiones y al menos 4 dígitos.
 */
export function normalizeDocument(raw: unknown) {
  if (typeof raw !== 'string') throw new BadRequestException('El CI es obligatorio.');
  const value = raw.normalize('NFKC').toUpperCase().replace(/\./g, '').replace(/\s+/g, ' ').replace(/\s*-\s*/g, '-').trim();
  if (!value) throw new BadRequestException('El CI es obligatorio.');
  if (!/^[A-Z0-9][A-Z0-9 -]{3,18}[A-Z0-9]$/.test(value) || (value.match(/\d/g)?.length ?? 0) < 4 || /^(.)\1+$/.test(documentKey(value))) {
    throw new BadRequestException('Ingresa un CI válido (por ejemplo 1234567, 1234567-1A o 1234567 LP).');
  }
  return value;
}

/** Clave canónica para detectar duplicados: `1234567 LP`, `1234567-LP` y `1234567LP` son el mismo documento. */
export const documentKey = (value: string) => value.toUpperCase().replace(/[^A-Z0-9]/g, '');

type Db = Prisma.TransactionClient | { $queryRaw: Prisma.TransactionClient['$queryRaw'] };

export async function assertDocumentAvailable(db: Db, document: string, exceptUserId?: bigint) {
  const rows = await db.$queryRaw<{ id: bigint }[]>`SELECT id FROM users WHERE regexp_replace(upper(document_number), '[^A-Z0-9]', '', 'g') = ${documentKey(document)} LIMIT 2`;
  if (rows.some(row => row.id !== exceptUserId)) throw new ConflictException('Ya existe una cuenta con ese CI.');
}

/** Muestra solo los últimos 3 caracteres del CI a quien no necesita verlo completo. */
export const maskDocument = (value?: string | null) => value ? `${'•'.repeat(Math.max(0, value.length - 3))}${value.slice(-3)}` : null;

export type IdentityHolder = { document_number: string | null; profile_photo_asset_id?: bigint | null };

/** Bloquea operaciones sensibles para cuentas heredadas sin CI (o sin foto cuando la operación la exige). */
export function assertIdentityComplete(user: IdentityHolder, options: { photo?: boolean; subject?: 'self' | 'holder' } = {}) {
  const who = options.subject === 'holder' ? 'El titular de la credencial' : 'Tu cuenta';
  if (!user.document_number?.trim()) throw new ConflictException({ statusCode: 409, code: 'PERFIL_INCOMPLETO', message: `${who} debe registrar su CI antes de continuar. Se completa en Mi cuenta.` });
  if (options.photo && !user.profile_photo_asset_id) throw new ConflictException({ statusCode: 409, code: 'FOTO_REQUERIDA', message: `${who} necesita una fotografía de perfil para esta operación.` });
}
