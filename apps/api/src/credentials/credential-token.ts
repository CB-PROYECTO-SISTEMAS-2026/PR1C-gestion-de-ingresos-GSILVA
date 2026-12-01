import { createHash } from 'node:crypto';

export const isCredentialToken = (value: unknown): value is string => typeof value === 'string' && /^[A-Za-z0-9_-]{40,60}$/.test(value);

export const hashCredentialToken = (token: string) => createHash('sha256').update(token).digest('hex');
