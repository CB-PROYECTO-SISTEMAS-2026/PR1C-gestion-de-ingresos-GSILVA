import { PrismaClient } from '@prisma/client';
import { randomUUID } from 'node:crypto';
import { AuthService } from '../src/auth/auth.service';
import { CheckoutService } from '../src/checkout/checkout.service';
import { EventManagementService } from '../src/event-management/event-management.service';
import { PublicEventsService } from '../src/public-events/public-events.service';
import { AssignmentsService } from '../src/assignments/assignments.service';
import { CredentialsService } from '../src/credentials/credentials.service';
import { InvitationsService } from '../src/invitations/invitations.service';

const url = process.env.S2_TEST_DATABASE_URL;
const testIfDb = url ? describe : describe.skip;

testIfDb('Sprint 2 · PostgreSQL real', () => {
  const prisma = url ? new PrismaClient({ datasources: { db: { url } } }) : new PrismaClient();
  const management = new EventManagementService(prisma as any);
  const storage: any = {
    receiptUrl: () => 'https://signed.example/receipt',
    uploadReceipt: jest.fn().mockResolvedValue({ provider: 'CLOUDINARY', publicId: 'test/receipt', secureUrl: 'https://hidden.example/receipt', mimeType: 'image/png', bytes: 8, originalFilename: 'receipt.png' }),
    uploadProfile: jest.fn().mockResolvedValue({ provider: 'CLOUDINARY', publicId: 'test/profile', secureUrl: 'https://test.example/profile', mimeType: 'image/png', bytes: 8, originalFilename: 'profile.png' }),
    remove: jest.fn(),
  };
  const invitations: { email: string; token: string }[] = [];
  const mail: any = { sendTicketInvitation: jest.fn(async (email: string, _name: string, _event: string, token: string) => { invitations.push({ email, token }); }), sendTicketConfirmed: jest.fn(), sendSafely: jest.fn(async (_label: string, work: () => Promise<void>) => { await work(); return true; }) };
  const invitationService = new InvitationsService(prisma as any, mail);
  // Foto PNG 500 × 500 válida para el control de calidad del registro.
  const photo = (() => { const b = Buffer.alloc(33); Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]).copy(b); b.writeUInt32BE(13, 8); b.write('IHDR', 12, 'ascii'); b.writeUInt32BE(500, 16); b.writeUInt32BE(500, 20); return { mimetype: 'image/png', originalname: 'p.png', buffer: b } as Express.Multer.File; })();
  const credentials = new CredentialsService(prisma as any);
  const checkout = new CheckoutService(prisma as any, management, storage, mail, credentials, invitationService);
  const admin = { user: { id: '1', globalRole: 'ADMIN' } };
  let buyerA: bigint, buyerB: bigint, eventId: bigint, typeId: bigint;

  /** El rol operativo se otorga primero (como al aceptar una invitación de personal QPass) y luego se asigna al evento. */
  const grantSupervisor = async (eventId: bigint, userId: bigint, scope: string) => {
    await prisma.event_assignments.create({ data: { user_id: userId, event_id: eventId, role: 'SUPERVISOR', scope, start_date: new Date(Date.now() - 60_000) } });
    return management.addStaff(admin, eventId, { userId: userId.toString(), role: 'SUPERVISOR', scope });
  };

  const createUser = async (email: string) => prisma.users.create({ data: { keycloak_id: randomUUID(), global_role: 'USER', first_name: 'Test', last_name: 'Buyer', email, document_number: `CI${randomUUID().slice(0, 8)}`, status: 'ACTIVE' } });
  const makeEvent = async (capacity: number) => {
    const e: any = await management.create(admin, { name: `Integración ${randomUUID()}`, newOrganization: { name: 'Organización QA' }, startAt: new Date(Date.now() + 7 * 86400000).toISOString(), endAt: new Date(Date.now() + 8 * 86400000).toISOString(), location: 'QA', maxCapacity: capacity, accessMode: 'VIRTUAL_QR', ticketTypes: [{ name: 'General', price: 25, quota: capacity }] }, { allowPastDates: true });
    const asset = await prisma.media_assets.create({ data: { provider: 'CLOUDINARY', public_id: `qa/bank-${randomUUID()}`, url: 'https://example.test/bank', mime_type: 'image/png', resource_type: 'image' } });
    await prisma.events.update({ where: { id: BigInt(e.id) }, data: { bank_qr_asset_id: asset.id } });
    return { id: BigInt(e.id), type: BigInt(e.ticket_types[0].id) };
  };
  const reserve = (userId: bigint, eid: bigint, tid: bigint, email: string) => checkout.create(userId, eid, { lines: [{ ticketTypeId: tid.toString(), beneficiaries: [{ name: 'Test Buyer', email }] }] });
  const image = { mimetype: 'image/png', originalname: 'receipt.png', buffer: Buffer.from([137,80,78,71,13,10,26,10]) } as Express.Multer.File;

  beforeAll(async () => {
    await prisma.$connect();
    const suffix = randomUUID();
    buyerA = (await createUser(`a-${suffix}@example.test`)).id;
    buyerB = (await createUser(`b-${suffix}@example.test`)).id;
    const event = await makeEvent(1); eventId = event.id; typeId = event.type;
    const adminRecord = await prisma.users.create({ data: { keycloak_id: randomUUID(), global_role: 'ADMIN', first_name: 'QA', last_name: 'Admin', email: `admin-${suffix}@example.test`, status: 'ACTIVE' } });
    admin.user.id = adminRecord.id.toString();
  });
  afterAll(async () => { await prisma.$disconnect(); });

  test('crea evento PROGRAMADO y lo lista', async () => {
    const list: any[] = await management.list(admin);
    expect(list.find(e => e.id === eventId.toString())?.status).toBe('PROGRAMADO');
  });

  test('dos compradores compiten por el último cupo sin sobreventa', async () => {
    const [a, b] = await Promise.allSettled([
      reserve(buyerA, eventId, typeId, (await prisma.users.findUniqueOrThrow({ where: { id: buyerA } })).email),
      reserve(buyerB, eventId, typeId, (await prisma.users.findUniqueOrThrow({ where: { id: buyerB } })).email),
    ]);
    expect([a,b].filter(x => x.status === 'fulfilled')).toHaveLength(1);
    expect([a,b].filter(x => x.status === 'rejected')).toHaveLength(1);
    const cap = await management.capacity(eventId);
    expect(cap.reserved).toBe(1);
    expect(cap.available).toBe(0);
    const winner: any = a.status === 'fulfilled' ? a.value : (b as PromiseFulfilledResult<any>).value;
    const owner = a.status === 'fulfilled' ? buyerA : buyerB;
    const stranger = owner === buyerA ? buyerB : buyerA;
    await expect(checkout.get(stranger, BigInt(winner.id))).rejects.toThrow('No tienes acceso');
    await checkout.receipt(owner, BigInt(winner.id), image);
    expect((await checkout.get(owner, BigInt(winner.id)) as any).status).toBe('PENDIENTE_APROBACION');
    await checkout.review(admin, eventId, BigInt(winner.id), 'APPROVE');
    await expect(checkout.review(admin, eventId, BigInt(winner.id), 'APPROVE')).resolves.toMatchObject({ status: 'APROBADA' });
    const tickets: any[] = await checkout.myTickets(owner);
    expect(tickets.find(t => t.orders.status === 'APROBADA')?.valid).toBe(true);
    const virtual = await credentials.virtualFor(BigInt(tickets[0].id), owner);
    expect(virtual.token).toMatch(/^[A-Za-z0-9_-]{40,60}$/);
    expect(await prisma.access_credentials.count({ where: { ticket_id: BigInt(tickets[0].id), status: 'ACTIVO' } })).toBe(1);
  });

  test('rechazo libera capacidad y crea entradas individuales para terceros', async () => {
    const { id, type } = await makeEvent(3);
    const email = (await prisma.users.findUniqueOrThrow({ where: { id: buyerA } })).email;
    const other = (await prisma.users.findUniqueOrThrow({ where: { id: buyerB } })).email;
    const fresh = `invite-${randomUUID()}@example.test`;
    const order: any = await checkout.create(buyerA, id, { lines: [{ ticketTypeId: type.toString(), beneficiaries: [{ name: 'Yo', email }, { name: 'Otro', email: other }, { name: 'Invitado', email: fresh }] }] });
    expect(order.tickets).toHaveLength(3);
    expect(order.tickets[0].id).not.toBe(order.tickets[1].id);
    // Sprint 3: la invitación existe desde la reserva, pero el correo se envía al aprobar (o al reenviarla).
    expect(invitations.some(i => i.email === fresh)).toBe(false);
    await checkout.resendInvitations(buyerA, BigInt(order.id));
    expect(invitations.some(i => i.email === fresh)).toBe(true);
    // La cuenta existente queda vinculada al instante.
    expect(order.tickets[1].beneficiary_user_id).toBe(buyerB.toString());
    expect((await management.capacity(id)).available).toBe(0);
    await checkout.receipt(buyerA, BigInt(order.id), image);
    await checkout.review(admin, id, BigInt(order.id), 'REJECT', 'No coincide con el pago');
    expect((await management.capacity(id)).available).toBe(3);
    expect((await checkout.myTickets(buyerB) as any[]).some(t => t.id === order.tickets[1].id && t.valid)).toBe(false);
    // Una orden rechazada revoca sus invitaciones: el enlace ya no sirve para reclamar la entrada.
    const invite = invitations.find(i => i.email === fresh)!;
    const jwt: any = { signAsync: jest.fn().mockResolvedValue('token') };
    const auth = new AuthService(prisma as any, jwt, storage, mail, invitationService);
    await expect(auth.register({ firstName: 'Invitado', lastName: 'QA', email: fresh, documentNumber: `${Math.floor(1000000 + Math.random() * 8000000)}`, phone: '70000000', password: 'Clave1234', confirmPassword: 'Clave1234', termsAccepted: true, inviteToken: invite.token }, photo)).rejects.toThrow('invitación');
  });

  test('mantiene precio histórico, protege comprobante y aísla eventos', async () => {
    const approved = await prisma.orders.findFirstOrThrow({ where: { event_id: eventId, status: 'APROBADA' }, include: { tickets: true } });
    const originalPrice = approved.tickets[0].unit_price_snapshot?.toString();
    await management.saveType(admin, eventId, { name: 'General actualizado', price: 99, quota: 1 }, typeId);
    const ticket = await prisma.tickets.findUniqueOrThrow({ where: { id: approved.tickets[0].id } });
    expect(ticket.unit_price_snapshot?.toString()).toBe(originalPrice);
    await expect(checkout.get(buyerA === approved.buyer_user_id ? buyerB : buyerA, approved.id)).rejects.toThrow('No tienes acceso');
    await expect(checkout.receipt(buyerA === approved.buyer_user_id ? buyerB : buyerA, approved.id, image)).rejects.toThrow('Orden no encontrada');
    const related: any = await management.create(admin, { name: `Organizador ${randomUUID()}`, newOrganization: { name: 'Otro organizador' }, organizerUserIds: [buyerB.toString()], startAt: new Date(Date.now() + 10 * 86400000).toISOString(), endAt: new Date(Date.now() + 11 * 86400000).toISOString(), location: 'QA', maxCapacity: 2, accessMode: 'VIRTUAL_QR', ticketTypes: [{ name: 'General', price: 10, quota: 2 }] }, { allowPastDates: true });
    const organizer = { user: { id: buyerB.toString(), globalRole: 'USER' } };
    expect((await management.detail(organizer, BigInt(related.id)) as any).id).toBe(related.id);
    await expect(management.detail(organizer, eventId)).rejects.toThrow('No tienes acceso');
    await expect(checkout.pending(organizer, eventId)).rejects.toThrow('Solo administración');
    const supervisor = await grantSupervisor(BigInt(related.id), buyerB, 'ACCESOS') as any;
    const operatorSession = { user: { id: buyerB.toString(), globalRole: 'USER' }, currentAssignment: { id: supervisor.id, role: 'SUPERVISOR', events: { id: related.id } } };
    const assignments = new AssignmentsService(prisma as any);
    expect((await assignments.operatorContext(operatorSession, BigInt(related.id)) as any).assignment.scope).toBe('ACCESOS');
    await expect(assignments.operatorContext(operatorSession, eventId)).rejects.toThrow('este evento');
    const publicEvents: any[] = await new PublicEventsService(prisma as any).list();
    expect(publicEvents.some(e => e.id === related.id)).toBe(true);
    await management.update(admin, BigInt(related.id), { status: 'CANCELADO' });
    // Un evento cancelado que aún no ocurrió sigue visible con su estado, sin venta.
    const after: any[] = await new PublicEventsService(prisma as any).list();
    expect(after.find(e => e.id === related.id)).toMatchObject({ status: 'CANCELADO', on_sale: false });
  });

  test('una cuenta creada después de la compra reclama su invitación', async () => {
    const event = await makeEvent(1);
    const email = `late-${randomUUID()}@example.test`;
    const order: any = await reserve(buyerA, event.id, event.type, email);
    await checkout.resendInvitations(buyerA, BigInt(order.id));
    const invite = invitations.find(i => i.email === email)!;
    const account = await createUser(email);
    const auth = new AuthService(prisma as any, { signAsync: jest.fn() } as any, storage, mail, invitationService);
    const claimer = { user: { id: account.id.toString(), email, globalRole: 'USER' } };
    await auth.claimInvitation(claimer, invite.token);
    expect((await checkout.myTickets(account.id) as any[]).some(t => t.id === order.tickets[0].id)).toBe(true);
    await expect(auth.claimInvitation(claimer, invite.token)).rejects.toThrow('utilizada');
  });

  test('una cuenta existente recibe la entrada vinculada sin pasos extra (Sprint 3)', async () => {
    const event = await makeEvent(1);
    const beneficiary = await prisma.users.findUniqueOrThrow({ where: { id: buyerB } });
    expect(beneficiary.email_verified_at).toBeNull();
    const order: any = await reserve(buyerA, event.id, event.type, beneficiary.email);
    expect(order.tickets[0].beneficiary_user_id).toBe(buyerB.toString());
    expect((await checkout.myTickets(buyerB) as any[]).some(t => t.id === order.tickets[0].id)).toBe(true);
    expect(await prisma.invitations.count({ where: { ticket_id: BigInt(order.tickets[0].id) } })).toBe(0);
  });
});
