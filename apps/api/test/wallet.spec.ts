import { PrismaClient } from '@prisma/client';
import { randomUUID } from 'node:crypto';
import { WalletExpirationService } from '../src/wallet/wallet-expiration.service';
import { CashService } from '../src/cash/cash.service';
import { buildWorld, disposable, testUrl, type World } from './helpers/s3-world';

/**
 * Billetera por evento (Sprint 3) sobre PostgreSQL real. Las pruebas concurrentes ejercen los bloqueos
 * `FOR UPDATE` reales de `event_wallets`, por eso no usan repositorios simulados.
 */
const integration = disposable ? describe : describe.skip;

integration('billetera por evento, recargas, ajustes, vencimiento y caja', () => {
  const prisma = new PrismaClient({ datasources: { db: { url: testUrl || 'postgresql://omitida@localhost:1/omitida' } } });
  let w: World;
  const recharge = (token: string, amount: string, key = randomUUID()) => w.wallet.recharge(w.recharger.session, w.eventId, token, amount, key);

  beforeAll(async () => { w = await buildWorld(prisma); });
  afterAll(async () => { await prisma.$disconnect(); });

  test('saldo inicial cero, recarga +100 en la billetera del evento e historial propio', async () => {
    const a = await w.attendeeWithTicket('ana');
    const before: any = await w.wallet.mine(a.user.id);
    expect(before.wallets).toHaveLength(1);
    expect(before.wallets[0]).toMatchObject({ balance: '0.00', walletId: null, expired: false });
    const result = await recharge(a.token, '100.00');
    expect(result.balance).toBe('100.00');
    const after: any = await w.wallet.mine(a.user.id);
    expect(after.wallets[0]).toMatchObject({ balance: '100.00', event: { id: w.eventId.toString() } });
    const lot = await prisma.wallet_lots.findFirstOrThrow({ where: { user_id: a.user.id } });
    expect(lot.wallet_id).toBe(BigInt(after.wallets[0].walletId));
    expect(await w.wallet.transactions(a.user.id, w.eventId)).toHaveLength(1);
  });

  test('dos recargas concurrentes dejan 150 sin perder una actualización', async () => {
    const a = await w.attendeeWithTicket('concurrente');
    await Promise.all([recharge(a.token, '100'), recharge(a.token, '50')]);
    expect((await w.wallet.mine(a.user.id) as any).wallets[0].balance).toBe('150.00');
    expect(await prisma.wallet_transactions.count({ where: { user_id: a.user.id, type: 'RECARGA' } })).toBe(2);
  });

  test('reintento con la misma clave no duplica la recarga', async () => {
    const a = await w.attendeeWithTicket('reintento');
    const key = randomUUID();
    await recharge(a.token, '100', key);
    const [x, y] = await Promise.all([recharge(a.token, '100', key), recharge(a.token, '100', key)]);
    expect([x.repeated, y.repeated]).toEqual([true, true]);
    expect(await prisma.wallet_transactions.count({ where: { user_id: a.user.id } })).toBe(1);
  });

  test('rechaza rol incorrecto, montos inválidos y operadores sin asignación', async () => {
    const a = await w.attendeeWithTicket('roles');
    await expect(w.wallet.recharge(a.session, w.eventId, a.token, '100', randomUUID())).rejects.toThrow('asignación de recargador');
    await expect(recharge(a.token, '0')).rejects.toThrow('monto debe');
    await expect(recharge(a.token, '-1')).rejects.toThrow('Monto inválido');
    await expect(recharge(a.token, '10001')).rejects.toThrow('no superar');
  });

  test('los puntos nunca pasan de un evento a otro', async () => {
    const other = await buildWorld(prisma);
    const a = await w.attendeeWithTicket('dos-eventos');
    // La misma persona compra también en el segundo evento.
    const order: any = await other.checkout.create(a.user.id, other.eventId, { lines: [{ ticketTypeId: other.typeFull.toString(), beneficiaries: [{ name: 'Dos Eventos', email: a.user.email }] }] });
    await other.checkout.receipt(a.user.id, BigInt(order.id), { mimetype: 'image/png', originalname: 'r.png', buffer: Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]) } as Express.Multer.File);
    await other.checkout.review(other.admin, other.eventId, BigInt(order.id), 'APPROVE');
    const ticketB = await prisma.tickets.findFirstOrThrow({ where: { order_id: BigInt(order.id) } });
    const tokenB = (await other.credentials.virtualFor(ticketB.id, a.user.id)).token;

    await recharge(a.token, '150');
    await other.wallet.recharge(other.recharger.session, other.eventId, tokenB, '80', randomUUID());
    const mine: any = await w.wallet.mine(a.user.id);
    const byEvent = Object.fromEntries(mine.wallets.map((row: any) => [row.event.id, row.balance]));
    expect(byEvent).toEqual({ [w.eventId.toString()]: '150.00', [other.eventId.toString()]: '80.00' });
    // QR del evento A en una operación del evento B: rechazado antes de revelar datos.
    await expect(other.wallet.recharge(other.recharger.session, other.eventId, a.token, '10', randomUUID())).rejects.toThrow('no pertenece a este evento');
    // Devolver 100 en B con 80 disponibles en B falla aunque A tenga 150.
    await expect(other.commerce.refund(other.refunder.session, other.eventId, { token: tokenB, amount: '100', operationKey: randomUUID() })).rejects.toThrow('billetera de este evento');
    const after: any = await w.wallet.mine(a.user.id);
    expect(after.wallets.find((row: any) => row.event.id === w.eventId.toString()).balance).toBe('150.00');
  });

  test('reversión en ventana crea inverso, conserva original, es idempotente y caduca a los 30 s', async () => {
    const a = await w.attendeeWithTicket('reversion');
    const original = await recharge(a.token, '100');
    const [r1, r2] = await Promise.all([w.wallet.reverse(w.recharger.session, w.eventId, BigInt(original.transactionId)), w.wallet.reverse(w.recharger.session, w.eventId, BigInt(original.transactionId))]);
    expect([r1.repeated, r2.repeated].sort()).toEqual([false, true]);
    expect(await prisma.wallet_transactions.count({ where: { user_id: a.user.id, type: 'REVERSION' } })).toBe(1);
    expect((await w.wallet.mine(a.user.id) as any).wallets[0].balance).toBe('0.00');
    const late = await recharge(a.token, '40');
    await prisma.wallet_transactions.update({ where: { id: BigInt(late.transactionId) }, data: { created_at: new Date(Date.now() - 31_000) } });
    await expect(w.wallet.reverse(w.recharger.session, w.eventId, BigInt(late.transactionId))).rejects.toThrow('plazo');
  });

  test('ajuste exige admin y motivo, se audita, cita soporte y no deja saldo negativo', async () => {
    const a = await w.attendeeWithTicket('ajuste');
    await expect(w.wallet.adjust(w.recharger.session, w.eventId, a.user.id, { amount: '10', direction: 'ADD', reason: 'Corrección de caja' })).rejects.toThrow('Solo administración');
    await expect(w.wallet.adjust(w.admin, w.eventId, a.user.id, { amount: '10', direction: 'ADD', reason: 'corto' })).rejects.toThrow('motivo');
    const ticket = await prisma.support_tickets.create({ data: { code: `SUP-T${Date.now() % 1_000_000}`, user_id: a.user.id, category: 'WALLET', subject: 'Recarga no aplicada', description: 'La recarga no se reflejó en mi saldo.' } });
    const result = await w.wallet.adjust(w.admin, w.eventId, a.user.id, { amount: '20', direction: 'ADD', reason: 'Corrección de caja', supportCode: ticket.code });
    expect(result.balance).toBe('20.00');
    expect((await prisma.wallet_transactions.findUniqueOrThrow({ where: { id: BigInt(result.transactionId) } })).support_ticket_id).toBe(ticket.id);
    expect(await prisma.audit_logs.count({ where: { entity_id: BigInt(result.transactionId), action_type: 'WALLET_ADJUSTMENT' } })).toBe(1);
    await expect(w.wallet.adjust(w.admin, w.eventId, a.user.id, { amount: '30', direction: 'SUBTRACT', reason: 'Corrección de caja' })).rejects.toThrow('Saldo insuficiente');
  });

  test('cierre de caja: esperado = recargas − devoluciones, diferencia declarada y revisión de administración', async () => {
    const cash = new CashService(prisma as any);
    const op = await w.staff('cajero', 'RECARGADOR');
    const a = await w.attendeeWithTicket('caja');
    await w.wallet.recharge(op.session, w.eventId, a.token, '300', randomUUID());
    await w.wallet.recharge(op.session, w.eventId, a.token, '200', randomUUID());
    const current: any = await cash.current(op.session, w.eventId);
    expect(current.open.summary).toMatchObject({ received: '500.00', delivered: '0.00', expected: '500.00' });
    await expect(cash.close(op.session, w.eventId, '490')).rejects.toThrow('explica el motivo');
    const closed: any = await cash.close(op.session, w.eventId, '490', 'Faltan Bs 10 de cambio');
    expect(closed).toMatchObject({ status: 'SUBMITTED', expected_amount: '500', declared_amount: '490', difference: '-10' });
    // Una reversión posterior al cierre no altera la caja declarada.
    const last = await prisma.wallet_transactions.findFirstOrThrow({ where: { operator_id: op.user.id, type: 'RECARGA' }, orderBy: { id: 'desc' } });
    await expect(w.wallet.reverse(op.session, w.eventId, last.id)).rejects.toThrow('caja');
    await expect(cash.review(op.session, BigInt(closed.id), 'CLOSE')).rejects.toThrow('administración');
    expect(await cash.review(w.admin, BigInt(closed.id), 'CLOSE')).toMatchObject({ status: 'CLOSED' });
    // La siguiente operación abre un turno nuevo.
    await w.wallet.recharge(op.session, w.eventId, a.token, '50', randomUUID());
    expect((await cash.current(op.session, w.eventId) as any).open.summary.expected).toBe('50.00');
  });

  test('vencimiento automático: EXPIRACION por el saldo restante, idempotente y sin operaciones posteriores', async () => {
    const world = await buildWorld(prisma);
    const a = await world.attendeeWithTicket('vence');
    await world.wallet.recharge(world.recharger.session, world.eventId, a.token, '35', randomUUID());
    // Simula un evento ya terminado cuyo vencimiento llegó.
    await prisma.$executeRaw`UPDATE event_days SET start_at = now() - interval '40 days', end_at = now() - interval '39 days' WHERE event_id = ${world.eventId}`;
    await prisma.events.update({ where: { id: world.eventId }, data: { start_at: new Date(Date.now() - 40 * 86_400_000), end_at: new Date(Date.now() - 39 * 86_400_000), points_expire_at: new Date(Date.now() - 1000) } });
    const expiration = new WalletExpirationService(prisma as any, world.mail.service);
    const [first, second] = await Promise.all([expiration.expireDue(world.eventId), expiration.expireDue(world.eventId)]);
    expect(Number(first.points) + Number(second.points)).toBe(35);
    await expiration.expireDue(world.eventId);
    const rows = await prisma.wallet_transactions.findMany({ where: { user_id: a.user.id, event_id: world.eventId, type: 'EXPIRACION' } });
    expect(rows).toHaveLength(1);
    expect(rows[0].amount.toFixed(2)).toBe('-35.00');
    const mine: any = await world.wallet.mine(a.user.id);
    expect(mine.wallets[0]).toMatchObject({ balance: '0.00', expired: true, status: 'EXPIRADA' });
    // El evento ya terminó: no admite recargas; la devolución sí se evalúa, y el saldo vencido no se devuelve.
    await expect(world.wallet.recharge(world.recharger.session, world.eventId, a.token, '10', randomUUID())).rejects.toThrow('finalizó');
    // Mesa de devoluciones posterior al evento (horario personalizado): aun así, el saldo vencido no se devuelve.
    await prisma.event_assignments.update({ where: { id: world.refunder.assignment.id }, data: { active_from: new Date(Date.now() - 41 * 86_400_000), active_until: new Date(Date.now() + 3_600_000) } });
    await expect(world.commerce.refund(world.refunder.session, world.eventId, { token: a.token, amount: '1', operationKey: randomUUID() })).rejects.toThrow('vencieron');
  });
});
