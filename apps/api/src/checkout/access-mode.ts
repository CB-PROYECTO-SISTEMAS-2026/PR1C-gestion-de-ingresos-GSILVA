export type TicketAccessMode = 'PHYSICAL' | 'VIRTUAL';
export function effectiveAccessMode(event: { access_mode: string; wristband_cutoff_at?: Date | null }, now = new Date()): TicketAccessMode {
  return event.access_mode === 'VIRTUAL_QR' || (event.wristband_cutoff_at != null && event.wristband_cutoff_at <= now) ? 'VIRTUAL' : 'PHYSICAL';
}
