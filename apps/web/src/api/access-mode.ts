export type AccessAvailability = { configuredAccessMode: string; effectiveAccessMode: 'PHYSICAL' | 'VIRTUAL'; physicalCutoffExpired: boolean };

export function accessNotice(value: AccessAvailability) {
  if (value.configuredAccessMode === 'PHYSICAL_WRISTBAND' && value.physicalCutoffExpired) {
    return { label: 'QR VIRTUAL', message: 'El plazo para obtener manilla física finalizó. Esta entrada utilizará QR virtual.' };
  }
  return value.effectiveAccessMode === 'PHYSICAL'
    ? { label: 'MANILLA FÍSICA', message: 'Esta entrada utilizará manilla física.' }
    : { label: 'QR VIRTUAL', message: 'Esta entrada utilizará QR virtual.' };
}
