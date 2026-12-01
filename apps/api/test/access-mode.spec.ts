import { effectiveAccessMode } from '../src/checkout/access-mode';

describe('event ticket access modality', () => {
  const now = new Date('2026-10-21T20:00:00.000Z');
  it('keeps wristband events physical before the cutoff', () => expect(effectiveAccessMode({ access_mode: 'PHYSICAL_WRISTBAND', wristband_cutoff_at: new Date('2026-10-21T21:00:00.000Z') }, now)).toBe('PHYSICAL'));
  it('switches new tickets to virtual QR at or after the cutoff', () => expect(effectiveAccessMode({ access_mode: 'PHYSICAL_WRISTBAND', wristband_cutoff_at: new Date('2026-10-21T19:59:59.000Z') }, now)).toBe('VIRTUAL'));
  it('keeps events configured for virtual QR virtual', () => expect(effectiveAccessMode({ access_mode: 'VIRTUAL_QR', wristband_cutoff_at: null }, now)).toBe('VIRTUAL'));
});
