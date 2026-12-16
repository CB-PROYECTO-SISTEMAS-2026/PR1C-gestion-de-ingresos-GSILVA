import { describe, expect, it } from 'vitest';
import { accessNotice } from './api/access-mode';

describe('QA-08: aviso de modalidad antes de reservar', () => {
  it('muestra manilla antes del cutoff', () => {
    expect(accessNotice({ configuredAccessMode: 'PHYSICAL_WRISTBAND', effectiveAccessMode: 'PHYSICAL', physicalCutoffExpired: false })).toEqual({ label: 'MANILLA FÍSICA', message: 'Esta entrada utilizará manilla física.' });
  });
  it('muestra QR virtual al llegar al cutoff y después', () => {
    const notice = accessNotice({ configuredAccessMode: 'PHYSICAL_WRISTBAND', effectiveAccessMode: 'VIRTUAL', physicalCutoffExpired: true });
    expect(notice.label).toBe('QR VIRTUAL');
    expect(notice.message).toContain('plazo para obtener manilla física finalizó');
  });
  it('muestra QR virtual para evento configurado virtual', () => {
    expect(accessNotice({ configuredAccessMode: 'VIRTUAL_QR', effectiveAccessMode: 'VIRTUAL', physicalCutoffExpired: false }).label).toBe('QR VIRTUAL');
  });
});
