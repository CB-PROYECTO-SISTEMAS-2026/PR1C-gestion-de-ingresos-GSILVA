import { calculateBatchQuantity, validateBatchQuantity } from './batch-rules';

describe('QR physical batch sizing', () => {
  it('adds reserve QR without treating them as issued tickets or capacity', () => {
    expect(calculateBatchQuantity(12, 5, 3)).toBe(14);
  });

  it('does not generate duplicates when existing stock already covers tickets and reserve', () => {
    expect(calculateBatchQuantity(12, 5, 17)).toBe(0);
    expect(() => validateBatchQuantity(0)).toThrow('No hay QR nuevos que generar.');
  });

  it('caps each generated batch at 500 QR', () => {
    expect(() => validateBatchQuantity(501)).toThrow('Genera lotes de hasta 500 QR.');
  });
});
