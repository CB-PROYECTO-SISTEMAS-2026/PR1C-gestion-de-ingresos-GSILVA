import { PrismaClient } from '@prisma/client';
import { randomUUID } from 'node:crypto';
import { PDFDocument } from 'pdf-lib';
import { AccessControlService } from '../src/access-control/access-control.service';
import { SettlementsService } from '../src/settlements/settlements.service';
import { AuthService } from '../src/auth/auth.service';
import { UsersService } from '../src/users/users.service';
import { buildWorld, disposable, receipt, storageMock, testUrl, type World } from './helpers/s3-world';

const integration = disposable ? describe : describe.skip;
const png = (() => { const b = Buffer.alloc(33); Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]).copy(b); b.writeUInt32BE(13, 8); b.write('IHDR', 12, 'ascii'); b.writeUInt32BE(600, 16); b.writeUInt32BE(600, 20); return b; })();
const photo = { mimetype: 'image/png', originalname: 'yo.png', size: png.length, buffer: png } as Express.Multer.File;

integration('Sprint 3 · flujos centrales con PostgreSQL real', () => {
  const prisma = new PrismaClient({ datasources: { db: { url: testUrl || 'postgresql://omitida@localhost:1/omitida' } } });
  let w: World;
  beforeAll(async () => { w = await buildWorld(prisma); });
  afterAll(async () => { await prisma.$disconnect(); });

  describe('eventos multidía y acceso por jornada', () => {
    it('el evento tiene dos jornadas y el Full Pass cubre ambas; la entrada de Día 1 solo la primera', async () => {
      const detail: any = await w.management.detail(w.admin, w.eventId);
      expect(detail.event_days).toHaveLength(2);
      expect(detail.ticket_types.find((t: any) => t.name === 'Full Pass').day_ids).toHaveLength(2);
      expect(detail.ticket_types.find((t: any) => t.name === 'Día 1').day_ids).toEqual([w.day1.toString()]);
      expect(detail.points_expire_at).toBe(new Date(new Date(detail.end_at).getTime() + 30 * 86_400_000).toISOString());
    });

    it('entrada Día 1 se rechaza en Día 2 y la presencia DENTRO/FUERA es independiente por día', async () => {
      const access = new AccessControlService(prisma as any);
      const door = await w.staff('puerta', 'SUPERVISOR', { scope: 'ACCESOS' });
      const dayOnly = await w.attendeeWithTicket('solo-dia1', w.typeDay1);
      const full = await w.attendeeWithTicket('full');
      // Mientras corre el Día 1 la puerta no registra movimientos de otra jornada.
      await expect(access.confirm(door.session, w.eventId, full.token, 'ENTRY', w.day2)).rejects.toMatchObject({ response: { code: 'DIA_NO_VIGENTE' } });
      await expect(access.confirm(door.session, w.eventId, dayOnly.token, 'ENTRY', w.day1)).resolves.toMatchObject({ ok: true, presence: 'DENTRO' });
      await expect(access.confirm(door.session, w.eventId, full.token, 'ENTRY')).resolves.toMatchObject({ ok: true });
      // Se simula la hora del Día 2 (solo se adelanta el reloj de la aplicación; la base sigue con su hora real).
      const second = await prisma.event_days.findUniqueOrThrow({ where: { id: w.day2 } });
      jest.useFakeTimers({ now: new Date(second.start_at.getTime() + 3_600_000), doNotFake: ['nextTick', 'setImmediate', 'clearImmediate', 'setTimeout', 'clearTimeout', 'setInterval', 'clearInterval', 'queueMicrotask', 'hrtime', 'performance'] });
      try {
        await expect(access.confirm(door.session, w.eventId, dayOnly.token, 'ENTRY')).rejects.toMatchObject({ response: { code: 'DIA_NO_AUTORIZADO' } });
        // Entrar el día 1 no significa estar dentro el día 2.
        await expect(access.confirm(door.session, w.eventId, full.token, 'EXIT')).rejects.toMatchObject({ response: { code: 'NO_DENTRO' } });
        await expect(access.confirm(door.session, w.eventId, full.token, 'ENTRY')).resolves.toMatchObject({ ok: true, presence: 'DENTRO' });
      } finally { jest.useRealTimers(); }
      const logs = await prisma.access_logs.findMany({ where: { user_id: full.user.id, result: 'AUTHORIZED' }, select: { event_day_id: true } });
      expect(logs.map(l => l.event_day_id).sort()).toEqual([w.day1, w.day2].sort());
      const activity: any = await access.activity(door.session, w.eventId, 10, w.day1);
      expect(activity.summary.inside).toBe(2);
    });

    it('aforo por jornada: dos compradores compiten por el último lugar del día sin sobreventa', async () => {
      const small: any = await w.management.create(w.admin, {
        name: `Mini ${w.tag}`, newOrganization: { name: 'Mini Org' }, startAt: new Date(Date.now() + 5 * 86_400_000).toISOString(), endAt: new Date(Date.now() + 6 * 86_400_000).toISOString(), location: 'QA', maxCapacity: 10, accessMode: 'VIRTUAL_QR',
        days: [{ date: '2030-01-01', startAt: '2030-01-01T20:00:00Z', endAt: '2030-01-02T04:00:00Z', capacity: 1 }, { date: '2030-01-02', startAt: '2030-01-02T20:00:00Z', endAt: '2030-01-03T04:00:00Z' }],
        ticketTypes: [{ name: 'Full Pass', price: 10, quota: 1 }],
      } as any, { allowPastDates: true });
      const bank = await prisma.media_assets.create({ data: { provider: 'CLOUDINARY', public_id: `qa/bank-${randomUUID()}`, url: 'https://example.test/b', mime_type: 'image/png', resource_type: 'image' } });
      await prisma.events.update({ where: { id: BigInt(small.id) }, data: { bank_qr_asset_id: bank.id } });
      const [a, b] = [await w.user('a-mini'), await w.user('b-mini')];
      const buy = (u: { id: bigint; email: string }) => w.checkout.create(u.id, BigInt(small.id), { lines: [{ ticketTypeId: small.ticket_types[0].id, beneficiaries: [{ name: 'QA', email: u.email }] }] });
      const results = await Promise.allSettled([buy(a), buy(b)]);
      expect(results.filter(r => r.status === 'fulfilled')).toHaveLength(1);
      const availability: any = await w.checkout.availability(BigInt(small.id));
      expect(availability.days[0]).toMatchObject({ capacity: 1, reserved: 1, available: 0 });
      expect(() => (w.management as any).validateQuotas([{ name: 'X', quota: 2, days: [0] }], [1])).toThrow('superan su aforo');
    });

    it('el vencimiento de puntos se configura y nunca antes del fin del evento', async () => {
      const detail: any = await w.management.detail(w.admin, w.eventId);
      await expect(w.management.update(w.admin, w.eventId, { pointsExpireAt: new Date(new Date(detail.end_at).getTime() - 1000).toISOString() })).rejects.toThrow('anterior al fin');
      const chosen = new Date(new Date(detail.end_at).getTime() + 10 * 86_400_000).toISOString();
      await w.management.update(w.admin, w.eventId, { pointsExpireAt: chosen });
      expect((await prisma.events.findUniqueOrThrow({ where: { id: w.eventId } })).points_expire_at?.toISOString()).toBe(chosen);
      expect(await prisma.audit_logs.count({ where: { event_id: w.eventId, action_type: 'VENCIMIENTO_PUNTOS_CAMBIADO' } })).toBe(1);
    });
  });

  describe('invitaciones por correo', () => {
    it('entrada para un tercero sin cuenta: invitación al aprobar, registro con CI y foto, token de un solo uso', async () => {
      const buyer = await w.user('comprador');
      const friend = `amigo-${randomUUID().slice(0, 8)}@example.test`;
      const order: any = await w.checkout.create(buyer.id, w.eventId, { lines: [{ ticketTypeId: w.typeFull.toString(), beneficiaries: [{ name: 'Amigo Invitado', email: friend }] }] });
      expect(w.mail.sent.filter(m => m.to === friend)).toHaveLength(0);
      await w.checkout.receipt(buyer.id, BigInt(order.id), receipt);
      await w.checkout.review(w.admin, w.eventId, BigInt(order.id), 'APPROVE');
      const sent = w.mail.sent.filter(m => m.to === friend && m.kind === 'ticket');
      expect(sent).toHaveLength(1);
      const token = sent[0].token!;
      const preview: any = await w.invitations.preview(token);
      expect(preview).toMatchObject({ kind: 'TICKET', state: 'PENDIENTE', accountExists: false, orderApproved: true, photoRequired: true });
      const auth = new AuthService(prisma as any, { signAsync: async () => 'jwt' } as any, storageMock, w.mail.service, w.invitations);
      const dto = { firstName: 'Amigo', lastName: 'Invitado', email: friend, documentNumber: `${Date.now() % 10_000_000} SC`, phone: '70000000', password: 'Clave1234', confirmPassword: 'Clave1234', termsAccepted: true, inviteToken: token };
      await expect(auth.register({ ...dto, documentNumber: '' }, photo)).rejects.toThrow('CI');
      const results = await Promise.allSettled([auth.register(dto, photo), auth.register({ ...dto, documentNumber: `${(Date.now() + 7) % 10_000_000} LP` }, photo)]);
      expect(results.filter(r => r.status === 'fulfilled')).toHaveLength(1);
      const account = await prisma.users.findFirstOrThrow({ where: { email: friend } });
      expect(await prisma.tickets.count({ where: { order_id: BigInt(order.id), beneficiary_user_id: account.id } })).toBe(1);
      expect(account.document_number).toMatch(/ (SC|LP)$/);
      expect((await w.invitations.preview(token) as any).state).toBe('ACEPTADA');
      await expect(w.invitations.accept({ user: { id: account.id.toString(), email: friend, globalRole: 'USER' } }, token)).rejects.toThrow('utilizada');
    });

    it('invitación de personal QPass: el trabajador acepta una vez y queda asignado con su rol', async () => {
      const email = `staff-${randomUUID().slice(0, 8)}@example.test`;
      const created: any = await w.invitations.inviteStaff(w.admin, { firstName: 'Rita', lastName: 'Caja', email, roleKey: 'SUPERVISOR_MANILLAS', eventId: w.eventId });
      expect(created.emailSent).toBe(true);
      const token = w.mail.sent.filter(m => m.to === email && m.kind === 'staff').at(-1)!.token!;
      const worker = await w.user('worker');
      await prisma.users.update({ where: { id: worker.id }, data: { email } });
      const session = { user: { id: worker.id.toString(), email, globalRole: 'USER' } };
      const results = await Promise.allSettled([w.invitations.accept(session, token), w.invitations.accept(session, token)]);
      expect(results.filter(r => r.status === 'fulfilled')).toHaveLength(1);
      expect(await prisma.event_assignments.count({ where: { user_id: worker.id, event_id: w.eventId, role: 'SUPERVISOR', scope: 'MANILLAS', status: 'ACTIVA' } })).toBe(1);
      await expect(w.invitations.inviteStaff(w.owner.session, { firstName: 'X', lastName: 'Y', email: 'x@y.test', roleKey: 'RECARGADOR', eventId: w.eventId })).rejects.toThrow('administración');
    });

    it('invitación de ayudante: queda vinculado solo al negocio y tienda que lo invitó', async () => {
      const email = `helper-${randomUUID().slice(0, 8)}@example.test`;
      await w.invitations.inviteHelper(w.owner.session, w.eventId, w.businessId, { firstName: 'Hugo', lastName: 'Barra', email, storeId: w.storeId });
      const token = w.mail.sent.filter(m => m.to === email && m.kind === 'helper').at(-1)!.token!;
      const auth = new AuthService(prisma as any, { signAsync: async () => 'jwt' } as any, storageMock, w.mail.service, w.invitations);
      await auth.register({ firstName: 'Hugo', lastName: 'Barra', email, documentNumber: `${(Date.now() + 99) % 10_000_000}`, phone: '71111111', password: 'Clave1234', confirmPassword: 'Clave1234', termsAccepted: true, inviteToken: token }, photo);
      const account = await prisma.users.findFirstOrThrow({ where: { email } });
      expect(await prisma.business_memberships.findFirst({ where: { user_id: account.id } })).toMatchObject({ business_id: w.businessId, role: 'HELPER' });
      expect(await prisma.helper_assignments.count({ where: { user_id: account.id, store_id: w.storeId, status: 'ACTIVA' } })).toBe(1);
      await expect(w.invitations.inviteHelper(w.admin, w.eventId, w.businessId, { firstName: 'A', lastName: 'B', email: 'a@b.test', storeId: w.storeId })).rejects.toThrow('No perteneces');
    });
  });

  describe('liquidación de negocios', () => {
    it('solicitud, aprobación, pago concurrente único, comprobante PDF y periodo siguiente sin solapes', async () => {
      const settlements = new SettlementsService(prisma as any);
      await w.business.moveStock(w.owner.session, w.eventId, w.businessId, w.storeId, w.productId, { type: 'RESTOCK', quantity: 20 });
      const buyer = await w.attendeeWithTicket('liq');
      await w.wallet.recharge(w.recharger.session, w.eventId, buyer.token, '200', randomUUID());
      await w.commerce.sale(w.helper.session, w.eventId, w.storeId, { token: buyer.token, lines: [{ productId: w.productId.toString(), quantity: 4 }], operationKey: randomUUID() });
      const view: any = await settlements.businessView(w.owner.session, w.eventId, w.businessId);
      expect(view.preview).toMatchObject({ salesCount: 1, grossPoints: '60.00', grossAmount: '60.00', commission: '0.00', netPayable: '60.00' });
      expect(view.eventFinished).toBe(false);
      // Con el evento en curso solo se ve el resumen; la solicitud llega al terminar.
      await expect(settlements.request(w.owner.session, w.eventId, w.businessId)).rejects.toThrow('cuando el evento termina');
      await w.management.update(w.admin, w.eventId, { status: 'FINALIZADO' });
      try {
      const [r1, r2] = await Promise.allSettled([settlements.request(w.owner.session, w.eventId, w.businessId), settlements.request(w.owner.session, w.eventId, w.businessId)]);
      expect([r1, r2].filter(r => r.status === 'fulfilled')).toHaveLength(1);
      const settlement: any = (r1.status === 'fulfilled' ? r1.value : (r2 as PromiseFulfilledResult<any>).value);
      // Ajuste autorizado antes de aprobar: solo administración, con motivo, y el neto se recalcula.
      await expect(settlements.adjust(w.owner.session, BigInt(settlement.id), '-10', 'Descuento pactado por botella rota')).rejects.toThrow('administración');
      await expect(settlements.adjust(w.admin, BigInt(settlement.id), '-10', 'corto')).rejects.toThrow('10 caracteres');
      await expect(settlements.adjust(w.admin, BigInt(settlement.id), '-100', 'Descuento mayor que el bruto vendido')).rejects.toThrow('negativo');
      await settlements.adjust(w.admin, BigInt(settlement.id), '-10.00', 'Descuento pactado por botella rota en barra');
      const adjusted = await prisma.business_settlements.findUniqueOrThrow({ where: { id: BigInt(settlement.id) } });
      expect([adjusted.adjustments_amount.toFixed(2), adjusted.net_payable.toFixed(2), adjusted.adjusted_by]).toEqual(['-10.00', '50.00', BigInt(w.admin.user.id)]);
      await expect(settlements.review(w.owner.session, BigInt(settlement.id), 'APPROVE')).rejects.toThrow('administración');
      await settlements.review(w.admin, BigInt(settlement.id), 'APPROVE');
      await expect(settlements.adjust(w.admin, BigInt(settlement.id), '5', 'Ajuste tardío después de aprobar')).rejects.toThrow('pendientes');
      // Un operador de devoluciones sin permiso explícito no puede pagar.
      await expect(settlements.pay(w.refunder.session, BigInt(settlement.id), { recipientUserId: w.owner.user.id, identityVerified: true })).rejects.toThrow('autorizado');
      await settlements.setPayPermission(w.admin, w.eventId, w.refunder.assignment.id, true);
      const pay = () => settlements.pay(w.refunder.session, BigInt(settlement.id), { recipientUserId: w.owner.user.id, identityVerified: true });
      const paid = await Promise.allSettled([pay(), pay()]);
      expect(paid.filter(r => r.status === 'fulfilled')).toHaveLength(1);
      await expect(pay()).rejects.toThrow('ya fue pagada');
      const row = await prisma.business_settlements.findUniqueOrThrow({ where: { id: BigInt(settlement.id) } });
      expect(row).toMatchObject({ status: 'PAID', recipient_user_id: w.owner.user.id, paid_by: w.refunder.user.id });
      expect(row.recipient_ci_snapshot).toBe(w.owner.user.document_number);
      const pdf = await settlements.receipt(w.owner.session, BigInt(settlement.id));
      expect((await PDFDocument.load(pdf.pdf)).getPageCount()).toBe(1);
      // El pago sale de la caja del operador.
      expect(row.cash_session_id).not.toBeNull();
      // Con el evento finalizado ya no hay ventas nuevas y lo pagado no se vuelve a liquidar.
      await expect(w.commerce.sale(w.helper.session, w.eventId, w.storeId, { token: buyer.token, lines: [{ productId: w.productId.toString(), quantity: 1 }], operationKey: randomUUID() })).rejects.toThrow('finalizó');
      await expect(settlements.request(w.owner.session, w.eventId, w.businessId)).rejects.toThrow('No hay ventas nuevas');
      const next: any = await settlements.businessView(w.owner.session, w.eventId, w.businessId);
      expect(next.preview).toMatchObject({ salesCount: 0, grossPoints: '0.00' });
      } finally {
        // El resto de la suite comparte este evento en curso.
        await prisma.events.update({ where: { id: w.eventId }, data: { status: 'ACTIVO' } });
      }
    });
  });

  describe('regresiones QA y fotografía', () => {
    it('QA-03: lote de 500 + lote de 1 sin códigos duplicados', async () => {
      const physical: any = await w.management.create(w.admin, { name: `Manillas ${w.tag}`, newOrganization: { name: 'Org M' }, startAt: new Date(Date.now() + 9 * 86_400_000).toISOString(), endAt: new Date(Date.now() + 10 * 86_400_000).toISOString(), location: 'QA', maxCapacity: 10, accessMode: 'PHYSICAL_WRISTBAND', wristbandCutoffAt: new Date(Date.now() + 8 * 86_400_000).toISOString(), ticketTypes: [{ name: 'General', price: 5, quota: 10 }] } as any, { allowPastDates: true });
      const bank = await prisma.media_assets.create({ data: { provider: 'CLOUDINARY', public_id: `qa/bank-${randomUUID()}`, url: 'https://example.test/b', mime_type: 'image/png', resource_type: 'image' } });
      await prisma.events.update({ where: { id: BigInt(physical.id) }, data: { bank_qr_asset_id: bank.id } });
      const buyer = await w.user('manilla');
      const order: any = await w.checkout.create(buyer.id, BigInt(physical.id), { lines: [{ ticketTypeId: physical.ticket_types[0].id, beneficiaries: [{ name: 'Manilla', email: buyer.email }] }] });
      await w.checkout.receipt(buyer.id, BigInt(order.id), receipt);
      await w.checkout.review(w.admin, BigInt(physical.id), BigInt(order.id), 'APPROVE');
      await w.credentials.createBatch(w.admin, BigInt(physical.id), 500, 500, 30);
      await w.credentials.createBatch(w.admin, BigInt(physical.id), 1, 500, 30);
      const codes = await prisma.access_credentials.findMany({ where: { event_id: BigInt(physical.id), type: 'PHYSICAL' }, select: { public_code: true } });
      expect(codes).toHaveLength(501);
      expect(new Set(codes.map(c => c.public_code)).size).toBe(501);
    });

    it('P2028: el reconciliador libera reservas vencidas, es idempotente y no se solapa', async () => {
      const buyer = await w.user('vencida');
      const order: any = await w.checkout.create(buyer.id, w.eventId, { lines: [{ ticketTypeId: w.typeDay1.toString(), beneficiaries: [{ name: 'Vencida', email: buyer.email }] }] });
      await prisma.orders.update({ where: { id: BigInt(order.id) }, data: { reservation_expires_at: new Date(Date.now() - 1000) } });
      await Promise.all([w.checkout.safeReconcile(), w.checkout.safeReconcile(), w.checkout.reconcileExpired()]);
      expect((await prisma.orders.findUniqueOrThrow({ where: { id: BigInt(order.id) } })).status).toBe('EXPIRADA');
      expect(await prisma.tickets.count({ where: { order_id: BigInt(order.id), status: 'CANCELADA' } })).toBe(1);
      expect((await w.checkout.reconcileExpired()).expired).toBe(0);
    });

    it('la foto se bloquea 24 h antes del evento y se desbloquea una vez con autorización de soporte', async () => {
      const users = new UsersService(prisma as any, storageMock);
      const soon = await buildWorld(prisma, { startInDays: 0.5 });
      const a = await soon.attendeeWithTicket('foto');
      await expect(users.updatePhoto(a.user.id, photo)).rejects.toThrow('24 horas');
      await prisma.users.update({ where: { id: a.user.id }, data: { photo_change_allowed_until: new Date(Date.now() + 3_600_000) } });
      await users.updatePhoto(a.user.id, photo);
      const change = await prisma.profile_photo_changes.findFirstOrThrow({ where: { user_id: a.user.id }, orderBy: { id: 'desc' } });
      expect(change.mode).toBe('AUTHORIZED');
      expect(change.previous_asset_id).not.toBeNull();
      await expect(users.updatePhoto(a.user.id, photo)).rejects.toThrow('24 horas');
    });
  });
});
