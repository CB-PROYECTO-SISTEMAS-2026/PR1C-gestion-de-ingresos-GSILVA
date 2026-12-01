import { ConflictException, NotFoundException } from '@nestjs/common';
import * as QRCode from 'qrcode';
import { VirtualQrService } from './virtual-qr.service';

jest.mock('qrcode', () => ({ toBuffer: jest.fn().mockResolvedValue(Buffer.from('png')) }));

describe('VirtualQrService', () => {
  const ticket = { id: 45n, event_id: 3n, access_mode: 'VIRTUAL_QR', events: { name: 'UMA Fest', access_mode: 'VIRTUAL_QR', wristband_cutoff_at: null }, access_credentials: [] };
  let tx: any;
  let service: VirtualQrService;
  beforeEach(() => {
    tx = { $queryRaw: jest.fn(), tickets: { findFirst: jest.fn().mockResolvedValue(ticket) }, access_credentials: { create: jest.fn(({ data }) => ({ id: 70n, ...data })) } };
    service = new VirtualQrService({ $transaction: jest.fn((fn: any) => fn(tx)) } as any);
    jest.clearAllMocks();
  });

  it('creates a persistent virtual credential and returns its QR image for the beneficiary', async () => {
    await expect(service.forTicket({ user: { id: '17' } }, 45n)).resolves.toMatchObject({ ticketId: '45', eventName: 'UMA Fest', credential: { id: '70', type: 'VIRTUAL', status: 'ACTIVO' }, image: 'data:image/png;base64,cG5n' });
    expect(tx.access_credentials.create).toHaveBeenCalledWith(expect.objectContaining({ data: expect.objectContaining({ event_id: 3n, ticket_id: 45n, type: 'VIRTUAL', status: 'ACTIVO', token_ciphertext: expect.any(String) }) }));
    expect(QRCode.toBuffer).toHaveBeenCalled();
  });

  it('does not issue a virtual QR while physical wristbands remain active', async () => {
    tx.tickets.findFirst.mockResolvedValue({ ...ticket, access_mode: null, events: { ...ticket.events, access_mode: 'PHYSICAL_WRISTBAND' } });
    await expect(service.forTicket({ user: { id: '17' } }, 45n)).rejects.toBeInstanceOf(ConflictException);
    expect(tx.access_credentials.create).not.toHaveBeenCalled();
  });

  it('only finds approved tickets belonging to the signed-in beneficiary', async () => {
    tx.tickets.findFirst.mockResolvedValue(null);
    await expect(service.forTicket({ user: { id: '17' } }, 45n)).rejects.toBeInstanceOf(NotFoundException);
    expect(tx.tickets.findFirst).toHaveBeenCalledWith(expect.objectContaining({ where: { id: 45n, beneficiary_user_id: 17n, status: 'APROBADO' } }));
  });
});
