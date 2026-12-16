export const points = (value: string) => new Intl.NumberFormat('es-BO', { minimumFractionDigits: 0, maximumFractionDigits: 2 }).format(Number(value));
export const dateTime = (value: string) => new Date(value).toLocaleString('es-BO', { dateStyle: 'medium', timeStyle: 'short', hourCycle: 'h23', timeZone: 'America/La_Paz' });
export function addMoney(left: string, right: string) {
  const cents = (value: string) => {
    const [whole, fraction = ''] = value.split('.');
    return Number(whole) * 100 + Number(fraction.padEnd(2, '0'));
  };
  const total = cents(left) + cents(right);
  return `${Math.floor(total / 100)}.${String(total % 100).padStart(2, '0')}`;
}

/** CI boliviano o documento extranjero: mismas reglas flexibles que valida el servidor. */
export function documentError(raw: string) {
  const value = raw.toUpperCase().replace(/\./g, '').replace(/\s+/g, ' ').trim();
  if (!value) return 'El CI es obligatorio.';
  if (!/^[A-Z0-9][A-Z0-9 -]{3,18}[A-Z0-9]$/.test(value) || (value.match(/\d/g)?.length ?? 0) < 4) return 'Ingresa un CI válido, por ejemplo 1234567, 1234567-1A o 1234567 LP.';
  return '';
}
