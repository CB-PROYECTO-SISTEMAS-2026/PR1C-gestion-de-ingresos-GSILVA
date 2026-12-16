import { createHash } from 'node:crypto';

/** Los QR solo transportan 32 bytes aleatorios en base64url; cualquier otra lectura se descarta sin consultar la base. */
export const isCredentialToken = (value: unknown): value is string => typeof value === 'string' && /^[A-Za-z0-9_-]{40,60}$/.test(value);

export const hashCredentialToken = (token: string) => createHash('sha256').update(token).digest('hex');
