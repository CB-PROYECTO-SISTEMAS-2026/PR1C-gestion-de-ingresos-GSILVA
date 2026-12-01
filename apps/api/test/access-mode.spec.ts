import { effectiveAccessMode } from '../src/checkout/access-mode';

describe('event ticket access modality', () => {
  it('keeps wristband events physical', () => expect(effectiveAccessMode({ access_mode: 'PHYSICAL_WRISTBAND' })).toBe('PHYSICAL'));
  it('sets virtual QR events as virtual', () => expect(effectiveAccessMode({ access_mode: 'VIRTUAL_QR' })).toBe('VIRTUAL'));
});
