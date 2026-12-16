import { PrismaClient } from '@prisma/client';
import { randomBytes, randomUUID } from 'node:crypto';
import { EventManagementService } from '../../src/event-management/event-management.service';
import { CheckoutService } from '../../src/checkout/checkout.service';
import { CredentialsService } from '../../src/credentials/credentials.service';
import { InvitationsService } from '../../src/invitations/invitations.service';
import { WalletService } from '../../src/wallet/wallet.service';
import { CommerceService } from '../../src/commerce/commerce.service';
import { BusinessService } from '../../src/business/business.service';

/**
 * Mundo de prueba Sprint 3 sobre PostgreSQL real: evento multidía con entradas reales aprobadas por el flujo
 * de compra, credenciales virtuales emitidas por el sistema, personal asignado y un negocio con tienda.
 * Requiere `S3_TEST_DATABASE_URL` apuntando a una base DESECHABLE con migraciones aplicadas (nunca Railway).
 */
jest.setTimeout(60_000);
export const testUrl = process.env.S3_TEST_DATABASE_URL;
export const disposable = !!testUrl && testUrl !== process.env.DATABASE_URL && !testUrl.includes('rlwy.net');
export type Session = { user: { id: string; globalRole: string; email?: string }; currentAssignment?: any };

export function mailMock() {
  const sent: { kind: string; to: string; token?: string }[] = [];
  const record = (kind: string) => jest.fn(async (to: string, ...rest: any[]) => { sent.push({ kind, to, token: typeof rest[2] === 'string' ? rest[2] : rest[0]?.token }); });
  return { sent, service: {
    sendSafely: jest.fn(async (_label: string, work: () => Promise<void>) => { await work(); return true; }),
    sendTicketInvitation: record('ticket'), sendTicketConfirmed: record('confirmed'), sendStaffInvitation: record('staff'), sendHelperInvitation: record('helper'),
    sendPointsExpiring: record('expiring'), sendPasswordReset: record('reset'), sendSupportUpdate: record('support'),
    status: () => ({ provider: 'test', external: false, from: 'test' }),
  } as any };
}

export const storageMock: any = {
  receiptUrl: () => 'https://signed.example/receipt',
  uploadReceipt: jest.fn(async () => ({ provider: 'CLOUDINARY', publicId: `qa/receipt-${randomUUID()}`, secureUrl: 'https://hidden.example/receipt', mimeType: 'image/png', bytes: 8, originalFilename: 'receipt.png' })),
  uploadProfile: jest.fn(async () => ({ provider: 'CLOUDINARY', publicId: `qa/profile-${randomUUID()}`, secureUrl: 'https://img.example/p.jpg', mimeType: 'image/png', bytes: 8, originalFilename: 'p.png', width: 500, height: 500 })),
  remove: jest.fn(),
};
export const receipt = { mimetype: 'image/png', originalname: 'receipt.png', buffer: Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]) } as Express.Multer.File;

export async function buildWorld(prisma: PrismaClient, options: { attendees?: number; startInDays?: number } = {}) {
  const db = prisma as any;
  const mail = mailMock();
  const management = new EventManagementService(db);
  const credentials = new CredentialsService(db);
  const invitations = new InvitationsService(db, mail.service);
  const checkout = new CheckoutService(db, management, storageMock, mail.service, credentials, invitations);
  const wallet = new WalletService(db);
  const commerce = new CommerceService(db, wallet);
  const business = new BusinessService(db);
  const tag = randomBytes(4).toString('hex');

  const user = async (label: string, globalRole = 'USER', withIdentity = true) => {
    const photo = withIdentity ? await prisma.media_assets.create({ data: { provider: 'CLOUDINARY', public_id: `qa/${label}-${randomUUID()}`, url: `https://img.example/${label}.jpg`, mime_type: 'image/jpeg', resource_type: 'image' } }) : null;
    return prisma.users.create({ data: { keycloak_id: randomUUID(), global_role: globalRole, first_name: label, last_name: 'QA', email: `${label}-${tag}-${randomUUID().slice(0, 6)}@example.test`, document_number: withIdentity ? `${Math.floor(1_000_000 + Math.random() * 8_999_999)}-${tag.slice(0, 2).toUpperCase()}` : null, status: 'ACTIVE', profile_photo_asset_id: photo?.id } });
  };
  const session = (row: { id: bigint; email?: string }, globalRole = 'USER'): Session => ({ user: { id: row.id.toString(), globalRole, email: row.email } });

  const adminRow = await user('admin', 'ADMIN');
  const admin = session(adminRow, 'ADMIN');
  // Por defecto la jornada 1 empezó hace 2 horas: el personal está dentro de su ventana operativa.
  const start = new Date(Date.now() + (options.startInDays ?? -2 / 24) * 86_400_000);
  const day = (offset: number) => ({ date: new Date(start.getTime() + offset * 86_400_000 - 4 * 3_600_000).toISOString().slice(0, 10), startAt: new Date(start.getTime() + offset * 86_400_000).toISOString(), endAt: new Date(start.getTime() + offset * 86_400_000 + 8 * 3_600_000).toISOString() });
  const businessRow = await prisma.businesses.create({ data: { name: `Urban Drinks ${tag}` } });
  const created: any = await management.create(admin, {
    name: `Festival QA ${tag}`, newOrganization: { name: `Org ${tag}` }, startAt: day(0).startAt, endAt: day(1).endAt, location: 'La Paz', maxCapacity: 50, accessMode: 'VIRTUAL_QR',
    days: [{ ...day(0), name: 'Día 1', capacity: 30 }, { ...day(1), name: 'Día 2' }],
    ticketTypes: [{ name: 'Día 1', price: 70, quota: 5, dayIndexes: [0] }, { name: 'Full Pass', price: 120, quota: 25, dayIndexes: [] }],
    businessIds: [businessRow.id.toString()],
  } as any, { allowPastDates: true });
  const eventId = BigInt(created.id);
  const [day1, day2] = created.event_days.map((d: any) => BigInt(d.id));
  const typeDay1 = BigInt(created.ticket_types.find((t: any) => t.name === 'Día 1').id);
  const typeFull = BigInt(created.ticket_types.find((t: any) => t.name === 'Full Pass').id);
  const bank = await prisma.media_assets.create({ data: { provider: 'CLOUDINARY', public_id: `qa/bank-${randomUUID()}`, url: 'https://example.test/bank', mime_type: 'image/png', resource_type: 'image' } });
  await prisma.events.update({ where: { id: eventId }, data: { bank_qr_asset_id: bank.id } });

  /** Compra real + comprobante + aprobación: devuelve el token de la credencial virtual emitida por el sistema. */
  const attendeeWithTicket = async (label: string, typeId = typeFull) => {
    const row = await user(label);
    const order: any = await checkout.create(row.id, eventId, { lines: [{ ticketTypeId: typeId.toString(), beneficiaries: [{ name: `${label} QA`, email: row.email }] }] });
    await checkout.receipt(row.id, BigInt(order.id), receipt);
    await checkout.review(admin, eventId, BigInt(order.id), 'APPROVE');
    const ticket = await prisma.tickets.findFirstOrThrow({ where: { order_id: BigInt(order.id) } });
    const pass = await credentials.virtualFor(ticket.id, row.id);
    return { user: row, session: session(row), ticketId: ticket.id, token: pass.token, orderId: BigInt(order.id) };
  };

  const staff = async (label: string, role: string, extra: Record<string, unknown> = {}) => {
    const row = await user(label);
    // start_date explícito: now() de PostgreSQL tiene microsegundos y una validación en el mismo milisegundo lo vería en el futuro.
    const assignment = await prisma.event_assignments.create({ data: { user_id: row.id, event_id: eventId, role, start_date: new Date(Date.now() - 60_000), ...extra } });
    return { user: row, assignment, session: { ...session(row), currentAssignment: { id: assignment.id.toString(), role, events: { id: eventId.toString() } } } as Session };
  };
  const recharger = await staff('recargador', 'RECARGADOR');
  const refunder = await staff('devoluciones', 'REFUND_OPERATOR');
  const owner = await staff('negocio', 'BUSINESS_USER');
  await prisma.business_memberships.create({ data: { business_id: businessRow.id, user_id: owner.user.id, role: 'BUSINESS_USER' } });
  const store: any = await business.createStore(owner.session, eventId, businessRow.id, { name: `Barra ${tag}` });
  const helper = await staff('ayudante', 'HELPER');
  await prisma.business_memberships.create({ data: { business_id: businessRow.id, user_id: helper.user.id, role: 'HELPER' } });
  await prisma.helper_assignments.create({ data: { user_id: helper.user.id, event_id: eventId, store_id: BigInt(store.id) } });
  const product: any = await business.createProduct(owner.session, eventId, businessRow.id, { name: 'Coca Cola', pricePoints: '15.00', initialStock: 2, lowStockThreshold: 1 });

  return { db, prisma, mail, management, credentials, invitations, checkout, wallet, commerce, business, admin, adminRow, eventId, day1, day2, typeDay1, typeFull, businessId: businessRow.id, storeId: BigInt(store.id), productId: BigInt(product.id), recharger, refunder, owner, helper, user, session, staff, attendeeWithTicket, tag };
}

export type World = Awaited<ReturnType<typeof buildWorld>>;
