import { PDFDocument } from 'pdf-lib';
import { generateBatchPdf } from './batch-pdf';

describe('physical QR batch PDF', () => {
  it('creates a printable PDF with one QR and its public code', async () => {
    const output = await generateBatchPdf([{ publicCode: 'E8-00001', token: 'a'.repeat(43) }], 25);
    const pdf = await PDFDocument.load(output);
    expect(output.subarray(0, 4).toString()).toBe('%PDF');
    expect(pdf.getPages()).toHaveLength(1);
  });
});
