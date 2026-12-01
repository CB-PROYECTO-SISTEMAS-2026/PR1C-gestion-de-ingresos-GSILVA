import { ConflictException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { createCipheriv, createDecipheriv, createHash, randomBytes } from 'node:crypto';
import * as QRCode from 'qrcode';
import { PrismaService } from '../prisma/prisma.service';

const hashToken = (token: string) => createHash('sha256').update(token).digest('hex');
const encryptToken = (token: string) => {
  const key = createHash('sha256').update(`uma-credentials-v1:${process.env.AUTH_SECRET || 'dev-only-change-me'}`).digest();
  const iv = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', key, iv);
  const encrypted = Buffer.concat([cipher.update(token, 'utf8'), cipher.final()]);
  return Buffer.concat([iv, cipher.getAuthTag(), encrypted]).toString('base64url');
};

@Injectable()
export class VirtualQrService {
  constructor(private readonly prisma: PrismaService) {}

  async forTicket(session: any, ticketId: bigint) {
    const userId = BigInt(session?.user?.id ?? 0);
    if (!userId) throw new ForbiddenException('Inicia sesión para consultar tu credencial.');
    const result = await this.prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM tickets WHERE id = ${ticketId} AND beneficiary_user_id = ${userId} FOR UPDATE`;
      const ticket = await tx.tickets.findFirst({ where: { id: ticketId, beneficiary_user_id: userId, status: 'APROBADO' }, select: { id: true, event_id: true, access_mode: true, events: { select: { name: true, access_mode: true, wristband_cutoff_at: true } }, access_credentials: { select: { id: true, type: true, public_code: true, token_ciphertext: true, status: true }, orderBy: { id: 'desc' }, take: 1 } } });
      if (!ticket) throw new NotFoundException('No encontramos una entrada aprobada para tu cuenta.');
      const virtualAllowed = ticket.access_mode === 'VIRTUAL_QR' || ticket.events.access_mode === 'VIRTUAL_QR' || (ticket.events.wristband_cutoff_at !== null && ticket.events.wristband_cutoff_at <= new Date());
      if (!virtualAllowed) throw new ConflictException('Esta entrada está configurada para manilla física.');
      let credential = ticket.access_credentials[0];
      if (!credential) {
        const token = randomBytes(32).toString('base64url');
        const suffix = randomBytes(4).toString('hex').toUpperCase();
        credential = await tx.access_credentials.create({ data: { event_id: ticket.event_id, ticket_id: ticket.id, type: 'VIRTUAL', status: 'ACTIVO', public_code: `V${ticket.event_id}-${ticket.id}-${suffix}`, token_hash: hashToken(token), token_ciphertext: encryptToken(token) }, select: { id: true, type: true, public_code: true, token_ciphertext: true, status: true } });
      } else if (credential.type !== 'VIRTUAL' || credential.status === 'INVALIDADO' || credential.status === 'ANULADO' || !credential.token_ciphertext) {
        throw new ConflictException('La credencial virtual de esta entrada no está activa.');
      }
      return { ticket, credential };
    });
    const { ticket, credential } = result;
    const encoded = Buffer.from(credential.token_ciphertext!, 'base64url');
    const key = createHash('sha256').update(`uma-credentials-v1:${process.env.AUTH_SECRET || 'dev-only-change-me'}`).digest();
    const decipher = createDecipheriv('aes-256-gcm', key, encoded.subarray(0, 12));
    decipher.setAuthTag(encoded.subarray(12, 28));
    const token = Buffer.concat([decipher.update(encoded.subarray(28)), decipher.final()]).toString('utf8');
    const image = await QRCode.toBuffer(token, { type: 'png', errorCorrectionLevel: 'H', margin: 3, width: 720 });
    return { ticketId: ticket.id.toString(), eventName: ticket.events.name, credential: { id: credential.id.toString(), type: credential.type, publicCode: credential.public_code, status: credential.status }, image: `data:image/png;base64,${image.toString('base64')}` };
  }
}
