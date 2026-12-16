/**
 * Zona horaria de la operación. Los eventos de QPass ocurren en Bolivia (UTC−4, sin horario de verano), así que toda fecha
 * se MUESTRA en esa zona aunque el navegador esté configurado en otra, y los campos `datetime-local` se interpretan en ella.
 * La API guarda y devuelve instantes UTC (ISO 8601).
 */
export const APP_TZ = 'America/La_Paz';
const OFFSET = '-04:00';

/** ISO → valor para `<input type="datetime-local">` en hora de Bolivia (AAAA-MM-DDTHH:mm). */
export function zonedInput(iso?: string | Date | null) {
  if (!iso) return '';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '';
  return new Date(date.getTime() - 4 * 3_600_000).toISOString().slice(0, 16);
}

/** Valor de `datetime-local` (hora de Bolivia) → ISO UTC para la API. */
export function zonedIso(local?: string | null) {
  if (!local) return undefined;
  const date = new Date(`${local.length === 16 ? `${local}:00` : local}${OFFSET}`);
  return Number.isNaN(date.getTime()) ? undefined : date.toISOString();
}

/** Formateador con la zona de la operación ya aplicada. */
export const fmt = (options: Intl.DateTimeFormatOptions) => (value: string | Date) => new Intl.DateTimeFormat('es-BO', { ...options, ...(options.hour || options.timeStyle ? { hourCycle: 'h23' as const } : {}), timeZone: APP_TZ }).format(new Date(value));
