import { BadRequestException } from '@nestjs/common';
import { isSupportedImage } from './file-options';

/** Lee ancho y alto de la cabecera PNG, JPEG o WEBP sin decodificar la imagen ni usar dependencias nativas. */
export function imageSize(buffer: Buffer): { width: number; height: number } | null {
  if (buffer.length > 24 && buffer.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]))) return { width: buffer.readUInt32BE(16), height: buffer.readUInt32BE(20) };
  if (buffer[0] === 0xff && buffer[1] === 0xd8) {
    let offset = 2;
    while (offset + 9 < buffer.length) {
      if (buffer[offset] !== 0xff) { offset++; continue; }
      const marker = buffer[offset + 1];
      const length = buffer.readUInt16BE(offset + 2);
      // SOF0..SOF15 salvo DHT (C4), JPG (C8) y DAC (CC) contienen las dimensiones.
      if (marker >= 0xc0 && marker <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(marker)) return { height: buffer.readUInt16BE(offset + 5), width: buffer.readUInt16BE(offset + 7) };
      offset += 2 + length;
    }
    return null;
  }
  if (buffer.toString('ascii', 0, 4) === 'RIFF' && buffer.toString('ascii', 8, 12) === 'WEBP') {
    const chunk = buffer.toString('ascii', 12, 16);
    if (chunk === 'VP8 ') return { width: buffer.readUInt16LE(26) & 0x3fff, height: buffer.readUInt16LE(28) & 0x3fff };
    if (chunk === 'VP8L') { const bits = buffer.readUInt32LE(21); return { width: (bits & 0x3fff) + 1, height: ((bits >> 14) & 0x3fff) + 1 }; }
    if (chunk === 'VP8X') return { width: buffer.readUIntLE(24, 3) + 1, height: buffer.readUIntLE(27, 3) + 1 };
  }
  return null;
}

export const MIN_PROFILE_SIDE = 240;

/**
 * Control de calidad de la fotografía de perfil en el servidor: formato real (firma del archivo), legible y
 * con resolución suficiente para reconocer a la persona. La detección de rostro ocurre en el navegador y la
 * verificación de identidad es siempre humana: aquí no se analiza ni se guarda ningún dato biométrico.
 */
export function assertProfilePhoto(file: Express.Multer.File) {
  if (!isSupportedImage(file)) throw new BadRequestException('La foto debe ser una imagen JPEG, PNG o WEBP válida.');
  const size = imageSize(file.buffer);
  if (!size || !size.width || !size.height) throw new BadRequestException('No se pudo leer la imagen. Sube una fotografía frontal de tu cara.');
  if (Math.min(size.width, size.height) < MIN_PROFILE_SIDE) throw new BadRequestException(`La fotografía es muy pequeña (mínimo ${MIN_PROFILE_SIDE} × ${MIN_PROFILE_SIDE} px). Sube una fotografía frontal de tu cara.`);
  const ratio = size.width / size.height;
  if (ratio > 2.2 || ratio < 0.45) throw new BadRequestException('La fotografía tiene un formato demasiado alargado. Usa una foto frontal de tu cara.');
  return size;
}
