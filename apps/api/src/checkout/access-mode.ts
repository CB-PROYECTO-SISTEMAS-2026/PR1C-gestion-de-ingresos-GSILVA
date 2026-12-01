export type TicketAccessMode = 'PHYSICAL' | 'VIRTUAL';
export function effectiveAccessMode(event: { access_mode: string }): TicketAccessMode {
  return event.access_mode === 'VIRTUAL_QR' ? 'VIRTUAL' : 'PHYSICAL';
}
