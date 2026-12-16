import { CheckoutService, effectiveAccessMode } from '../src/checkout/checkout.service';

describe('modalidad de la entrada al aprobar', () => {
  const cutoff = new Date('2026-10-05T20:00:00Z');
  const physical = { access_mode: 'PHYSICAL_WRISTBAND', wristband_cutoff_at: cutoff };
  it('conserva manilla antes del cutoff y entrega QR virtual desde el cutoff', () => {
    expect(effectiveAccessMode(physical, new Date('2026-10-05T19:59:59Z'))).toBe('PHYSICAL');
    expect(effectiveAccessMode(physical, cutoff)).toBe('VIRTUAL');
    expect(effectiveAccessMode(physical, new Date('2026-10-05T20:00:01Z'))).toBe('VIRTUAL');
  });
  it('un evento virtual permanece virtual', () => {
    expect(effectiveAccessMode({ access_mode: 'VIRTUAL_QR', wristband_cutoff_at: null }, new Date())).toBe('VIRTUAL');
  });
  it('QA-08: disponibilidad comunica QR virtual después del cutoff incluso sin cupos', async () => {
    const event = { id: 1n, name: 'QA', access_mode: 'PHYSICAL_WRISTBAND', wristband_cutoff_at: new Date(Date.now() - 1000), bank_qr_asset_id: 3n, ticket_types: [] };
    const prisma: any = { events: { findFirst: jest.fn().mockResolvedValue(event) } };
    const events: any = { capacity: jest.fn().mockResolvedValue({ available: 0, total: 100, days: [] }) };
    const service = new CheckoutService(prisma, events, {} as any, {} as any, {} as any, {} as any);
    const result: any = await service.availability(1n);
    expect(result.capacity.available).toBe(0);
    expect(result.configuredAccessMode).toBe('PHYSICAL_WRISTBAND');
    expect(result.effectiveAccessMode).toBe('VIRTUAL');
    expect(result.physicalCutoffExpired).toBe(true);
  });
});

describe('aprobación transaccional', () => {
  it('emite QR virtuales en lote y usa un plazo suficiente para la transacción', async () => {
    const order = { id: 4n, event_id: 1n, status: 'PENDIENTE_APROBACION', reserved_quantity: 2,
      payment_receipts: [{ id: 3n }], tickets: [8n, 9n].map(id => ({ id, event_id: 1n, status: 'PENDIENTE', beneficiary_email: `b${id}@qpass.test`, beneficiary_name: 'Beneficiario', ticket_types: { name: 'General' }, users: null })) };
    const tx: any = {
      $queryRaw: jest.fn(),
      orders: { findUnique: jest.fn().mockResolvedValue(order), update: jest.fn() },
      events: { findUniqueOrThrow: jest.fn().mockResolvedValue({ access_mode: 'VIRTUAL_QR', wristband_cutoff_at: null }) },
      payment_receipts: { update: jest.fn() },
      tickets: { updateMany: jest.fn() },
      audit_logs: { create: jest.fn() },
      invitations: { updateMany: jest.fn() },
    };
    const prisma: any = { $transaction: jest.fn(async (action, _options) => action(tx)), orders: { findUniqueOrThrow: jest.fn().mockResolvedValue({ users: { first_name: 'Ana', last_name: 'Rojas' }, events: { name: 'QA', start_at: new Date(), primary_color: null } }) } };
    const invitations: any = { ticketInvitation: jest.fn().mockResolvedValue('t'.repeat(64)) };
    const mail: any = { sendSafely: jest.fn().mockResolvedValue(true) };
    const credentials: any = { issueVirtualForTickets: jest.fn() };
    const service = new CheckoutService(prisma, { assertAdmin: jest.fn() } as any, {} as any, mail, credentials, invitations);
    jest.spyOn(service, 'get').mockResolvedValue({ status: 'APROBADA' } as any);
    await service.review({ user: { id: '1', globalRole: 'ADMIN' } }, 1n, 4n, 'APPROVE');
    expect(credentials.issueVirtualForTickets).toHaveBeenCalledWith(tx, [8n, 9n], 1n);
    expect(tx.tickets.updateMany).toHaveBeenCalledWith({ where: { order_id: 4n, status: 'PENDIENTE' }, data: expect.objectContaining({ access_mode: 'VIRTUAL' }) });
    expect(tx.audit_logs.create).toHaveBeenCalledTimes(1);
    expect(prisma.$transaction.mock.calls[0][1]).toMatchObject({ timeout: 30_000, maxWait: 10_000 });
    // Entradas sin titular: el token de invitación se rota al aprobar y se envía el correo (fuera de la transacción).
    expect(invitations.ticketInvitation).toHaveBeenCalledTimes(2);
    expect(mail.sendSafely).toHaveBeenCalledTimes(2);
  });
});
