import { PDFDocument, StandardFonts, rgb } from 'pdf-lib';
import * as QRCode from 'qrcode';

export async function generateBatchPdf(credentials: Array<{ publicCode: string; token: string }>, sizeMm: number) {
  const qrPoints = sizeMm * 72 / 25.4;
  const cellWidth = qrPoints + 14;
  const cellHeight = qrPoints + 26;
  const pdf = await PDFDocument.create();
  const font = await pdf.embedFont(StandardFonts.HelveticaBold);
  const cols = Math.max(1, Math.floor((595 - 28) / cellWidth));
  const rows = Math.max(1, Math.floor((842 - 28) / cellHeight));
  let page = pdf.addPage([595, 842]);
  for (let index = 0; index < credentials.length; index++) {
    if (index > 0 && index % (cols * rows) === 0) page = pdf.addPage([595, 842]);
    const position = index % (cols * rows);
    const x = 14 + (position % cols) * cellWidth;
    const y = 842 - 14 - (Math.floor(position / cols) + 1) * cellHeight;
    const credential = credentials[index];
    const png = await QRCode.toBuffer(credential.token, { type: 'png', errorCorrectionLevel: 'M', margin: 1, width: 360 });
    const image = await pdf.embedPng(png);
    page.drawImage(image, { x: x + 7, y: y + 17, width: qrPoints, height: qrPoints });
    page.drawText(credential.publicCode, { x: x + 7, y: y + 7, size: 8, font, color: rgb(0, 0, 0) });
  }
  return Buffer.from(await pdf.save());
}
