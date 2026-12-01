import { ExpirationNotificationsService } from './expiration-notifications.service';

describe('ExpirationNotificationsService', () => {
  it('stores one notice per user and event and sends the amount and expiry date', async () => {
    const candidate = { user_id: 7n, event_id: 4n, email: 'user@example.test', first_name: 'Ana', last_name: 'Paz', event_name: 'Festival UMA', amount: '35.50', end_at: new Date('2026-11-01T00:00:00Z') };
    const tx = { $queryRaw: jest.fn(), notifications: { findFirst: jest.fn().mockResolvedValue(null), create: jest.fn().mockResolvedValue({ id: 11n }) } };
    const prisma = { $queryRaw: jest.fn().mockResolvedValue([candidate]), $transaction: jest.fn((callback: any) => callback(tx)) } as any;
    const mail = { sendWalletExpirationWarning: jest.fn().mockResolvedValue(undefined) } as any;
    const service = new ExpirationNotificationsService(prisma, mail);
    await expect(service.notifyUpcomingExpirations(new Date('2026-11-24T00:00:00Z'))).resolves.toBe(1);
    expect(tx.notifications.create).toHaveBeenCalledWith({ data: expect.objectContaining({ type: 'WALLET_EXPIRATION_WARNING', user_id: 7n, event_id: 4n, message: expect.stringContaining('Bs 35.50') }) });
    expect(mail.sendWalletExpirationWarning).toHaveBeenCalledWith('user@example.test', 'Ana Paz', 'Festival UMA', '35.50', new Date('2026-12-01T00:00:00.000Z'));
  });

  it('does not resend a notice already recorded for the user and event', async () => {
    const tx = { $queryRaw: jest.fn(), notifications: { findFirst: jest.fn().mockResolvedValue({ id: 11n }), create: jest.fn() } };
    const prisma = { $queryRaw: jest.fn().mockResolvedValue([{ user_id: 7n, event_id: 4n }]), $transaction: jest.fn((callback: any) => callback(tx)) } as any;
    const mail = { sendWalletExpirationWarning: jest.fn() } as any;
    const service = new ExpirationNotificationsService(prisma, mail);
    await expect(service.notifyUpcomingExpirations(new Date())).resolves.toBe(0);
    expect(mail.sendWalletExpirationWarning).not.toHaveBeenCalled();
  });
});
