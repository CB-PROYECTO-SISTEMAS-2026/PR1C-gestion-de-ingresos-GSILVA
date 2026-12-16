import { PrismaClient } from '@prisma/client';
import { randomBytes, randomUUID } from 'node:crypto';
import { AccessControlService } from '../src/access-control/access-control.service';
import { AuditService } from '../src/audit/audit.service';
import { AuthService } from '../src/auth/auth.service';
import { CheckoutService } from '../src/checkout/checkout.service';
import { CredentialsService } from '../src/credentials/credentials.service';
import { hashCredentialToken } from '../src/credentials/credential-token';
import { EventManagementService } from '../src/event-management/event-management.service';
import { InvitationsService } from '../src/invitations/invitations.service';

/**
 * Control de acceso (S2-24..S2-28) contra PostgreSQL real.
 * Requiere una base desechable con las migraciones aplicadas; ver docs/SPRINT-2-CIERRE.md.
 * Nunca apuntar S2_TEST_DATABASE_URL a Railway: el suite crea eventos, usuarios y movimientos.
 */
const url = process.env.S2_TEST_DATABASE_URL;
const describeIfDb = url ? describe : describe.skip;

type Session = { user: { id: string; globalRole: string } };

describeIfDb('Sprint 2 · control de acceso con PostgreSQL real', () => {
  const prisma = url ? new PrismaClient({ datasources: { db: { url } } }) : new PrismaClient();
  const db = prisma as any;
  const management = new EventManagementService(db);
  const credentials = new CredentialsService(db);
  const access = new AccessControlService(db);
  const audit = new AuditService(db);
  const storage: any = {
    receiptUrl: () => 'https://signed.example/receipt',
    uploadReceipt: jest.fn().mockResolvedValue({ provider: 'CLOUDINARY', publicId: 'qa/receipt', secureUrl: 'https://hidden.example/receipt', mimeType: 'image/png', bytes: 8, originalFilename: 'receipt.png' }),
    remove: jest.fn(),
  };
  const mail: any = { sendTicketInvitation: jest.fn(), sendTicketConfirmed: jest.fn(), sendSafely: jest.fn(async () => true) };
  const checkout = new CheckoutService(db, management, storage, mail, credentials, new InvitationsService(db, mail));
  const receipt = { mimetype: 'image/png', originalname: 'receipt.png', buffer: Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]) } as Express.Multer.File;
  const reveal = (ciphertext: string | null) => (credentials as unknown as { decrypt(value: string | null): string }).decrypt(ciphertext);

  const admin: Session = { user: { id: '0', globalRole: 'ADMIN' } };
  let doorA: Session, doorB: Session, wristbandsA: Session, stranger: Session;
  let eventA: bigint, eventB: bigint;
  let attendee: { id: bigint }, guest: { id: bigint };
  let attendeeTicket: bigint, guestTicket: bigint;
  const freeTokens: string[] = [];
  let tokenB: string;

  /** El rol operativo se otorga primero (como al aceptar una invitación de personal QPass) y luego se asigna al evento. */
  const grantSupervisor = async (eventId: bigint, userId: bigint, scope: string) => {
    await prisma.event_assignments.create({ data: { user_id: userId, event_id: eventId, role: 'SUPERVISOR', scope, start_date: new Date(Date.now() - 60_000) } });
    return management.addStaff(admin, eventId, { userId: userId.toString(), role: 'SUPERVISOR', scope });
  };

  const session = (id: bigint, globalRole = 'USER'): Session => ({ user: { id: id.toString(), globalRole } });
  const user = async (label: string, withPhoto = true) => {
    const photo = withPhoto ? await prisma.media_assets.create({ data: { provider: 'CLOUDINARY', public_id: `qa/profile-${randomUUID()}`, url: `https://img.example/${label}.jpg`, mime_type: 'image/jpeg', resource_type: 'image' } }) : null;
    return prisma.users.create({ data: { keycloak_id: randomUUID(), global_role: 'USER', first_name: label, last_name: 'QA', email: `${label}-${randomUUID()}@example.test`, document_number: `CI${randomBytes(5).toString('hex')}`, status: 'ACTIVE', profile_photo_asset_id: photo?.id } });
  };
  const physicalEvent = async (capacity: number) => {
    // Evento en curso (empezó hace 1 h): la puerta y las manillas solo operan dentro de la ventana del supervisor.
    const start = new Date(Date.now() - 3_600_000);
    const created: any = await management.create(admin, { name: `Acceso ${randomUUID()}`, newOrganization: { name: 'Organización QA' }, startAt: start.toISOString(), endAt: new Date(start.getTime() + 86_400_000).toISOString(), wristbandCutoffAt: new Date(start.getTime() + 12 * 3_600_000).toISOString(), location: 'QA', maxCapacity: capacity, accessMode: 'PHYSICAL_WRISTBAND', ticketTypes: [{ name: 'General', price: 20, quota: capacity }] }, { allowPastDates: true });
    const bankQr = await prisma.media_assets.create({ data: { provider: 'CLOUDINARY', public_id: `qa/bank-${randomUUID()}`, url: 'https://example.test/bank', mime_type: 'image/png', resource_type: 'image' } });
    await prisma.events.update({ where: { id: BigInt(created.id) }, data: { bank_qr_asset_id: bankQr.id } });
    return { id: BigInt(created.id), typeId: created.ticket_types[0].id as string };
  };
  /** Recorre la compra real: reserva, comprobante y aprobación administrativa. */
  const approvedTicket = async (eventId: bigint, typeId: string, owner: { id: bigint }) => {
    const email = (await prisma.users.findUniqueOrThrow({ where: { id: owner.id } })).email;
    const order: any = await checkout.create(owner.id, eventId, { lines: [{ ticketTypeId: typeId, beneficiaries: [{ name: 'Titular QA', email }] }] });
    await checkout.receipt(owner.id, BigInt(order.id), receipt);
    await checkout.review(admin, eventId, BigInt(order.id), 'APPROVE');
    return BigInt(order.tickets[0].id);
  };
  const printedTokens = async (eventId: bigint) => {
    const rows = await prisma.access_credentials.findMany({ where: { event_id: eventId, status: 'DISPONIBLE' }, orderBy: { id: 'asc' }, select: { token_ciphertext: true } });
    return rows.map(row => reveal(row.token_ciphertext));
  };
  const auditActions = async (eventId: bigint) => (await prisma.audit_logs.findMany({ where: { event_id: eventId }, select: { action_type: true } })).map(row => row.action_type);

  beforeAll(async () => {
    process.env.AUTH_SECRET ||= 'clave-de-integracion-control-acceso';
    await prisma.$connect();
    const adminUser = await prisma.users.create({ data: { keycloak_id: randomUUID(), global_role: 'ADMIN', first_name: 'Admin', last_name: 'QA', email: `admin-${randomUUID()}@example.test`, status: 'ACTIVE' } });
    admin.user.id = adminUser.id.toString();

    const a = await physicalEvent(5);
    const b = await physicalEvent(5);
    eventA = a.id; eventB = b.id;
    attendee = await user('asistente');
    guest = await user('invitado');
    attendeeTicket = await approvedTicket(eventA, a.typeId, attendee);
    guestTicket = await approvedTicket(eventA, a.typeId, guest);
    const otherTicket = await approvedTicket(eventB, b.typeId, await user('ajeno'));

    const doorUserA = await user('puerta-a'), doorUserB = await user('puerta-b'), bandsUserA = await user('manillas-a'), plain = await user('sin-rol');
    await grantSupervisor(eventA, doorUserA.id, 'ACCESOS');
    await grantSupervisor(eventB, doorUserB.id, 'ACCESOS');
    await grantSupervisor(eventA, bandsUserA.id, 'MANILLAS');
    doorA = session(doorUserA.id); doorB = session(doorUserB.id); wristbandsA = session(bandsUserA.id); stranger = session(plain.id);

    await credentials.createBatch(admin, eventA, 6, 4, 25);
    freeTokens.push(...await printedTokens(eventA));
    await credentials.createBatch(admin, eventB, 1, 0, 25);
    [tokenB] = await printedTokens(eventB);
    await credentials.assign(wristbandsA, eventA, attendeeTicket, freeTokens.shift()!);
    // La manilla de B la entrega su propio supervisor: administración no opera puestos de manillas.
    const bandsUserB = await user('manillas-b');
    await grantSupervisor(eventB, bandsUserB.id, 'MANILLAS');
    await credentials.assign(session(bandsUserB.id), eventB, otherTicket, tokenB);
    await expect(credentials.assign(admin, eventB, otherTicket, tokenB)).rejects.toThrow('supervisor de manillas');
  });
  afterAll(async () => { await prisma.$disconnect(); });

  const activeToken = async (ticketId: bigint) => {
    const row = await prisma.access_credentials.findFirstOrThrow({ where: { ticket_id: ticketId, status: 'ACTIVO' }, select: { token_ciphertext: true } });
    return reveal(row.token_ciphertext);
  };

  test('QR válido: devuelve ficha con fotografía, CI y presencia sin registrar movimiento', async () => {
    const result = await access.verify(doorA, eventA, await activeToken(attendeeTicket), 'ENTRY');
    expect(result).toMatchObject({ ok: true, action: 'ENTRY', presence: 'FUERA' });
    if (!result.ok) throw new Error('esperaba verificación correcta');
    expect(result.attendee.user?.photoUrl).toContain('asistente');
    expect(result.attendee.user?.documentNumber).toMatch(/^CI/);
    expect(JSON.stringify(result)).not.toMatch(/token/i);
    expect(await prisma.access_logs.count({ where: { event_id: eventA } })).toBe(0);
  });

  test('QR inválido y QR desconocido se rechazan y se auditan como QR_INVALIDO', async () => {
    await expect(access.verify(doorA, eventA, 'texto-cualquiera', 'ENTRY')).resolves.toMatchObject({ ok: false, code: 'QR_INVALIDO' });
    await expect(access.confirm(doorA, eventA, randomBytes(32).toString('base64url'), 'ENTRY')).rejects.toMatchObject({ response: { code: 'QR_INVALIDO' } });
    expect((await auditActions(eventA)).filter(a => a === 'QR_INVALIDO')).toHaveLength(2);
  });

  test('aislamiento: credencial de otro evento se rechaza sin revelar al titular', async () => {
    const result = await access.verify(doorA, eventA, tokenB, 'ENTRY');
    expect(result).toMatchObject({ ok: false, code: 'QR_EVENTO_INCORRECTO' });
    expect(result.attendee).toBeUndefined();
    await expect(access.confirm(doorA, eventA, tokenB, 'ENTRY')).rejects.toMatchObject({ response: { code: 'QR_EVENTO_INCORRECTO' } });
    expect(await prisma.event_attendee_state.count({ where: { event_id: eventA } })).toBe(0);
  });

  test('permisos: supervisor de otro evento, de manillas o sin rol no operan la puerta del evento A', async () => {
    const token = await activeToken(attendeeTicket);
    await expect(access.verify(doorB, eventA, token, 'ENTRY')).rejects.toThrow('entrada/salida');
    await expect(access.confirm(wristbandsA, eventA, token, 'ENTRY')).rejects.toThrow('entrada/salida');
    await expect(access.activity(stranger, eventA, 10)).rejects.toThrow('entrada/salida');
    await expect(credentials.candidates(doorA, eventA, 'asistente')).rejects.toThrow('manillas');
    await expect(credentials.assign(doorA, eventA, guestTicket, freeTokens[0])).rejects.toThrow('manillas');
    expect((await access.operableEvents(doorA) as any[]).map(e => e.id)).toEqual([eventA.toString()]);
  });

  test('credencial no asignada y entrada no aprobada se rechazan', async () => {
    await expect(access.verify(doorA, eventA, freeTokens[0], 'ENTRY')).resolves.toMatchObject({ ok: false, code: 'CREDENCIAL_NO_ASIGNADA' });
    const pending = await user('pendiente');
    const order = await prisma.orders.create({ data: { event_id: eventA, buyer_user_id: pending.id, status: 'PENDIENTE_APROBACION', reserved_quantity: 1 } });
    const type = await prisma.ticket_types.findFirstOrThrow({ where: { event_id: eventA } });
    const ticket = await prisma.tickets.create({ data: { order_id: order.id, event_id: eventA, ticket_type_id: type.id, beneficiary_user_id: pending.id, beneficiary_email: 'pendiente@example.test', status: 'PENDIENTE', access_mode: 'PHYSICAL' } });
    const token = randomBytes(32).toString('base64url');
    await prisma.access_credentials.create({ data: { event_id: eventA, ticket_id: ticket.id, type: 'PHYSICAL', status: 'ACTIVO', public_code: `QA-${randomUUID().slice(0, 8)}`, token_hash: hashCredentialToken(token) } });
    await expect(access.confirm(doorA, eventA, token, 'ENTRY')).rejects.toMatchObject({ response: { code: 'ENTRADA_NO_VALIDA' } });
  });

  test('entrada, segunda entrada rechazada, salida, segunda salida rechazada y reingreso', async () => {
    const token = await activeToken(attendeeTicket);
    await expect(access.confirm(doorA, eventA, token, 'ENTRY')).resolves.toMatchObject({ ok: true, presence: 'DENTRO' });
    await expect(access.confirm(doorA, eventA, token, 'ENTRY')).rejects.toMatchObject({ response: { code: 'YA_DENTRO', message: 'Acceso denegado: el usuario ya se encuentra dentro del evento.' } });
    await expect(access.verify(doorA, eventA, token, 'ENTRY')).resolves.toMatchObject({ ok: false, code: 'YA_DENTRO', attendee: { presence: 'DENTRO' } });
    await expect(access.confirm(doorA, eventA, token, 'EXIT')).resolves.toMatchObject({ ok: true, presence: 'FUERA' });
    await expect(access.confirm(doorA, eventA, token, 'EXIT')).rejects.toMatchObject({ response: { code: 'NO_DENTRO', message: 'Salida denegada: el usuario no se encuentra actualmente dentro del evento.' } });
    await expect(access.confirm(doorA, eventA, token, 'ENTRY')).resolves.toMatchObject({ ok: true, presence: 'DENTRO' });

    const logs = await prisma.access_logs.findMany({ where: { event_id: eventA, user_id: attendee.id }, orderBy: { id: 'asc' }, select: { action: true, result: true, supervisor_id: true } });
    expect(logs.filter(l => l.result === 'AUTHORIZED').map(l => l.action)).toEqual(['ENTRY', 'EXIT', 'ENTRY']);
    expect(logs.filter(l => l.result === 'DENIED').map(l => l.action)).toEqual(['ENTRY', 'ENTRY', 'EXIT']);
    expect(logs.every(l => l.supervisor_id === BigInt(doorA.user.id))).toBe(true);
    const state = await prisma.event_attendee_state.findUniqueOrThrow({ where: { event_id_user_id: { event_id: eventA, user_id: attendee.id } } });
    expect(state.presence_status).toBe('DENTRO');
  });

  test('dos escaneos simultáneos de entrada registran una sola entrada', async () => {
    const assign = await credentials.assign(wristbandsA, eventA, guestTicket, freeTokens.shift()!);
    expect(assign.replaced).toBe(false);
    const token = await activeToken(guestTicket);
    const results = await Promise.allSettled([access.confirm(doorA, eventA, token, 'ENTRY'), access.confirm(doorA, eventA, token, 'ENTRY')]);
    expect(results.filter(r => r.status === 'fulfilled')).toHaveLength(1);
    expect(await prisma.access_logs.count({ where: { event_id: eventA, user_id: guest.id, action: 'ENTRY', result: 'AUTHORIZED' } })).toBe(1);
  });

  test('dos puestos no pueden asignar el mismo QR disponible a dos entradas', async () => {
    const third = await user('tercero');
    const type = await prisma.ticket_types.findFirstOrThrow({ where: { event_id: eventA } });
    const thirdTicket = await approvedTicket(eventA, type.id.toString(), third);
    const contested = freeTokens[0];
    const otherSupervisor = await user('manillas-a2');
    await grantSupervisor(eventA, otherSupervisor.id, 'AMBOS');
    const lost = await prisma.access_credentials.findFirstOrThrow({ where: { ticket_id: guestTicket, status: 'ACTIVO' } });
    const results = await Promise.allSettled([
      credentials.assign(wristbandsA, eventA, thirdTicket, contested),
      credentials.assign(session(otherSupervisor.id), eventA, guestTicket, contested, 'Manilla rota'),
    ]);
    expect(results.filter(r => r.status === 'fulfilled')).toHaveLength(1);
    expect(await prisma.access_credentials.count({ where: { token_hash: hashCredentialToken(contested), status: 'ACTIVO' } })).toBe(1);
    // Si ganó la reposición, la manilla anterior quedó invalidada; si no, sigue activa. Nunca ambas cosas a medias.
    const lostNow = await prisma.access_credentials.findUniqueOrThrow({ where: { id: lost.id } });
    const replacementWon = results[1].status === 'fulfilled';
    expect(lostNow.status).toBe(replacementWon ? 'INVALIDADO' : 'ACTIVO');
  });

  test('reposición: invalida la anterior, activa la nueva para la misma entrada y conserva la presencia', async () => {
    const oldToken = await activeToken(attendeeTicket);
    const old = await prisma.access_credentials.findUniqueOrThrow({ where: { token_hash: hashCredentialToken(oldToken) } });
    const replacementToken = (await printedTokens(eventA))[0];
    await expect(credentials.assign(wristbandsA, eventA, attendeeTicket, replacementToken)).rejects.toThrow('Usa reposición');
    const result = await credentials.assign(wristbandsA, eventA, attendeeTicket, replacementToken, 'Manilla extraviada');
    expect(result.replaced).toBe(true);

    expect((await prisma.access_credentials.findUniqueOrThrow({ where: { id: old.id } })).status).toBe('INVALIDADO');
    const fresh = await prisma.access_credentials.findUniqueOrThrow({ where: { token_hash: hashCredentialToken(replacementToken) } });
    expect(fresh).toMatchObject({ status: 'ACTIVO', ticket_id: attendeeTicket });
    expect(await prisma.access_credentials.count({ where: { ticket_id: attendeeTicket, status: 'ACTIVO' } })).toBe(1);
    const history = await prisma.credential_assignments.findFirstOrThrow({ where: { credential_id: fresh.id } });
    expect(history).toMatchObject({ previous_credential_id: old.id, user_id: attendee.id, reason: 'Manilla extraviada' });

    await expect(access.confirm(doorA, eventA, oldToken, 'EXIT')).rejects.toMatchObject({ response: { code: 'CREDENCIAL_INVALIDADA' } });
    // El asistente seguía dentro: la nueva manilla registra su salida sin perder el estado.
    await expect(access.confirm(doorA, eventA, replacementToken, 'EXIT')).resolves.toMatchObject({ ok: true, presence: 'FUERA' });
  });

  test('invalidación sin reposición deja la entrada sin credencial activa y lista para una nueva', async () => {
    const before = await prisma.access_credentials.findFirstOrThrow({ where: { ticket_id: attendeeTicket, status: 'ACTIVO' } });
    await credentials.invalidate(wristbandsA, eventA, attendeeTicket, 'Reporte de robo');
    expect((await prisma.access_credentials.findUniqueOrThrow({ where: { id: before.id } })).status).toBe('INVALIDADO');
    await expect(credentials.invalidate(wristbandsA, eventA, attendeeTicket, 'Reporte de robo')).rejects.toThrow('no tiene una manilla activa');
    const next = (await printedTokens(eventA))[0];
    await expect(credentials.assign(wristbandsA, eventA, attendeeTicket, next)).resolves.toMatchObject({ replaced: false });
  });

  test('QR virtual aprobado opera la puerta con las mismas reglas', async () => {
    const start = new Date(Date.now() - 3_600_000);
    const created: any = await management.create(admin, { name: `Virtual ${randomUUID()}`, newOrganization: { name: 'Organización QA' }, startAt: start.toISOString(), endAt: new Date(start.getTime() + 86_400_000).toISOString(), location: 'QA', maxCapacity: 2, accessMode: 'VIRTUAL_QR', ticketTypes: [{ name: 'General', price: 5, quota: 2 }] }, { allowPastDates: true });
    const virtualEvent = BigInt(created.id);
    const bankQr = await prisma.media_assets.create({ data: { provider: 'CLOUDINARY', public_id: `qa/bank-${randomUUID()}`, url: 'https://example.test/bank', mime_type: 'image/png', resource_type: 'image' } });
    await prisma.events.update({ where: { id: virtualEvent }, data: { bank_qr_asset_id: bankQr.id } });
    const holder = await user('virtual');
    const ticketId = await approvedTicket(virtualEvent, created.ticket_types[0].id, holder);
    const pass = await credentials.virtualFor(ticketId, holder.id);
    // Administración no opera la puerta; lo hace el supervisor de accesos asignado al evento.
    await expect(access.confirm(admin, virtualEvent, pass.token, 'ENTRY')).rejects.toThrow('entrada/salida');
    const doorVirtual = await user('puerta-virtual');
    await grantSupervisor(virtualEvent, doorVirtual.id, 'ACCESOS');
    await expect(access.confirm(session(doorVirtual.id), virtualEvent, pass.token, 'ENTRY')).resolves.toMatchObject({ ok: true, attendee: { credential: { type: 'VIRTUAL' } } });
    await expect(access.confirm(session(doorVirtual.id), virtualEvent, pass.token, 'ENTRY')).rejects.toMatchObject({ response: { code: 'YA_DENTRO' } });
    await expect(access.verify(doorA, virtualEvent, pass.token, 'EXIT')).rejects.toThrow('entrada/salida');
  });

  test('auditoría por evento: entradas, salidas, rechazos, asignaciones y reposiciones con su actor', async () => {
    const actions = await auditActions(eventA);
    for (const expected of ['ENTRADA_CONFIRMADA', 'SALIDA_CONFIRMADA', 'ENTRADA_RECHAZADA', 'SALIDA_RECHAZADA', 'QR_INVALIDO', 'QR_EVENTO_INCORRECTO', 'QR_ASIGNADO', 'QR_REASIGNADO', 'QR_INVALIDADO', 'ORDER_APPROVED']) {
      expect(actions).toContain(expected);
    }
    const entry = await prisma.audit_logs.findFirstOrThrow({ where: { event_id: eventA, action_type: 'ENTRADA_CONFIRMADA' }, include: { event_assignments: true } });
    expect(entry).toMatchObject({ actor_user_id: BigInt(doorA.user.id), result: 'SUCCESS', entity_type: 'ACCESS_LOG' });
    expect(entry.event_assignments).toMatchObject({ role: 'SUPERVISOR', scope: 'ACCESOS', event_id: eventA });
    const replacement = await prisma.audit_logs.findFirstOrThrow({ where: { event_id: eventA, action_type: 'QR_REASIGNADO' } });
    expect(replacement.reason).toBeTruthy();

    const page = await audit.listForEvent(eventA, { action: 'ENTRADA_RECHAZADA', limit: 50 }) as any;
    expect(page.items.length).toBeGreaterThan(0);
    expect(page.items.every((item: any) => item.action_type === 'ENTRADA_RECHAZADA')).toBe(true);
    expect((await audit.listForEvent(eventB, { limit: 50 }) as any).items.some((item: any) => item.action_type === 'ENTRADA_CONFIRMADA')).toBe(false);
  });

  test('actividad de puerta: resumen persistido y visible para el supervisor del evento', async () => {
    const fresh = new PrismaClient({ datasources: { db: { url } } });
    try {
      const activity = await new AccessControlService(fresh as any).activity(doorA, eventA, 100) as any;
      expect(activity.summary.entries).toBe(await prisma.access_logs.count({ where: { event_id: eventA, action: 'ENTRY', result: 'AUTHORIZED' } }));
      expect(activity.summary.inside).toBe(await prisma.event_attendee_state.count({ where: { event_id: eventA, presence_status: 'DENTRO' } }));
      expect(activity.logs[0]).toHaveProperty('supervisor.first_name');
    } finally { await fresh.$disconnect(); }
  });

  test('la sesión de un supervisor AMBOS conserva su asignación y abre la puerta', async () => {
    const both = await user('ambos');
    await grantSupervisor(eventA, both.id, 'AMBOS');
    const auth = new AuthService(db, { signAsync: jest.fn() } as any, storage, mail, new InvitationsService(db, mail));
    const built: any = await auth.buildSession(both.id);
    expect(built.homeRoute).toBe('/supervisor/access');
    expect(built.currentAssignment.scope).toBe('AMBOS');
    expect(built.capabilities).toEqual({ attendeeModules: false });
    await expect(access.verify(session(both.id), eventA, freeTokens[freeTokens.length - 1], 'ENTRY')).resolves.toMatchObject({ ok: false });
  });
});
