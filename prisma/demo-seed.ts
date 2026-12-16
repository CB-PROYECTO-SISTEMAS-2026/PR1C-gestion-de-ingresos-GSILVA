import 'reflect-metadata';
import 'dotenv/config';
import { Prisma, PrismaClient } from '@prisma/client';
import * as argon2 from 'argon2';
import { randomBytes, randomUUID } from 'node:crypto';
import { mkdirSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { CredentialsService } from '../apps/api/src/credentials/credentials.service';
import { cashSummary } from '../apps/api/src/cash/cash-session';
import { loadManifest, type DemoAsset } from './demo-assets';

/**
 * Escenario de demostración «sistema en uso» (npm run demo:reset).
 *
 * VACÍA la base (todas las tablas salvo el historial de migraciones) y crea un escenario coherente como si QPass llevara
 * tres meses operando. Todas las fechas son relativas a HOY en Bolivia, así que conviene ejecutarlo poco antes de presentar:
 *
 *  · Neon Pulse Cochabamba 2026 ........ EN CURSO (ayer, hoy y mañana) · manillas físicas y QR virtuales, puerta, recargas, ventas, cajas
 *                                        Sebastián, Jorge y Natalia todavía no recogieron su manilla (para la demo de asignación)
 *  · Andes Sound Festival La Paz 2026 ... FINALIZADO hace 5 días · liquidaciones pagada / aprobada / pendiente, devoluciones
 *  · Rock en el Valle Tarija 2026 ....... FINALIZADO hace 3 semanas · todo cerrado y liquidado
 *  · Noche de Stand-up La Paz ........... FINALIZADO hace 33 días · teatro, puntos vencidos
 *  · Noche de Gala QPass 2026 ........... FINALIZADO hace 45 días · puntos vencidos
 *  · Feria Sabores de Bolivia 2026 ...... FINALIZADO hace 2 meses · dos días con manillas físicas, tres liquidaciones pagadas
 *  · Bienvenida Univalle 2026 ........... FINALIZADO hace 12 semanas · fiesta universitaria con QR
 *  · Oktober Fest Santa Cruz 2026 ....... A LA VENTA (en 9 días) · manilla física, pagos por revisar, invitaciones, stock cargado
 *  · Countdown 2027 Cochabamba .......... A LA VENTA (31 de diciembre) · QR en el teléfono
 *  · Electro Carnaval Oruro 2027 ........ A LA VENTA (en ~10 semanas) · preventa recién abierta
 *  · Jazz Festival Sucre 2026 ........... CANCELADO · historial conservado
 *
 * Las imágenes (fotos reales, logos, QR de cobro y comprobantes) ya están en Cloudinary: ver prisma/demo-assets.ts.
 * Solo corre contra una base local salvo que se defina DEMO_SEED=true. Nunca en producción.
 */
const prisma = new PrismaClient();
/** Carpeta donde se deja la lista de QR físicos libres. */
const OUTPUT_DIR = process.env.DEMO_OUTPUT_DIR || '.local-db';
const HOUR = 3_600_000, DAY = 86_400_000, MIN = 60_000;

/* ---------- Fechas en hora de Bolivia (UTC−4, sin horario de verano) ---------- */
/** Día operativo en Bolivia: hasta las 03:00 se considera que sigue la noche anterior (las jornadas de Neon Pulse van de 07:00 a 02:00). */
const todayBo = () => new Date(Date.now() - 4 * HOUR - 3 * HOUR).toISOString().slice(0, 10);
const addDays = (ymd: string, n: number) => new Date(Date.parse(`${ymd}T12:00:00Z`) + n * DAY).toISOString().slice(0, 10);
const at = (ymd: string, hh: number, mm = 0) => new Date(`${ymd}T${String(hh).padStart(2, '0')}:${String(mm).padStart(2, '0')}:00-04:00`);
const dateOnly = (ymd: string) => new Date(`${ymd}T00:00:00Z`);
const plus = (date: Date, ms: number) => new Date(date.getTime() + ms);
const minDate = (...dates: Date[]) => new Date(Math.min(...dates.map(d => d.getTime())));

/* ---------- Azar determinista: el escenario es siempre el mismo ---------- */
let seed = 20261201;
const rand = () => { seed = (seed * 1103515245 + 12345) % 2147483648; return seed / 2147483648; };
const between = (min: number, max: number) => Math.floor(min + rand() * (max - min + 1));
const pick = <T>(items: readonly T[]) => items[Math.floor(rand() * items.length)];
const shuffle = <T>(items: readonly T[]) => { const copy = [...items]; for (let i = copy.length - 1; i > 0; i--) { const j = Math.floor(rand() * (i + 1)); [copy[i], copy[j]] = [copy[j], copy[i]]; } return copy; };
const spread = (from: Date, to: Date, n: number) => Array.from({ length: n }, () => new Date(from.getTime() + rand() * Math.max(0, to.getTime() - from.getTime()))).sort((a, b) => +a - +b);
const dec = (value: number | string) => new Prisma.Decimal(value);
const slug = (text: string) => text.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '.').replace(/^\.|\.$/g, '');

function guard() {
  let host = '';
  try { host = new URL(process.env.DATABASE_URL || '').hostname; } catch { throw new Error('DATABASE_URL inválida.'); }
  if (!['localhost', '127.0.0.1'].includes(host) && process.env.DEMO_SEED !== 'true') throw new Error(`La base (${host}) no es local. Para cargar la demo en una base de pruebas define DEMO_SEED=true. Nunca en producción.`);
  const password = process.env.DEMO_PASSWORD;
  if (!password || password.length < 10) throw new Error('DEMO_PASSWORD debe tener al menos 10 caracteres (ver .env).');
  return password;
}

/** Vacía TODAS las tablas de datos (no toca el historial de migraciones) y reinicia los identificadores. */
async function wipe() {
  const tables = await prisma.$queryRaw<{ tablename: string }[]>`SELECT tablename FROM pg_tables WHERE schemaname = 'public' AND tablename <> '_prisma_migrations'`;
  if (!tables.length) return;
  await prisma.$executeRawUnsafe(`TRUNCATE TABLE ${tables.map(t => `"${t.tablename}"`).join(', ')} RESTART IDENTITY CASCADE`);
}

/* ======================================================================
   Personas
   ====================================================================== */
type User = { id: bigint; email: string; first_name: string; last_name: string; document_number: string | null };
type Operator = { id: bigint; assignment: bigint };
type Ev = { id: bigint; name: string; start: Date; end: Date; days: { id: bigint; name: string | null; start_at: Date; end_at: Date }[]; types: Record<string, { id: bigint; price: number; days: number[] }> };
type Product = { id: bigint; name: string; price: number };

/** Público: [clave de foto, nombre, apellido]. Las 12 primeras son las personas «con historia» de la demo. */
const CROWD: [string, string, string][] = [
  ['w01', 'Carla', 'Méndez'], ['w02', 'Lucía', 'Vargas'], ['m01', 'Mateo', 'Quispe'], ['w03', 'Valentina', 'Gutiérrez'], ['m02', 'Sebastián', 'Torrez'], ['w04', 'Camila', 'Flores'],
  ['m03', 'Andrés', 'Mamani'], ['w05', 'Daniela', 'Choque'], ['m04', 'Gabriel', 'Rocha'], ['w06', 'Natalia', 'Arce'], ['m05', 'Jorge', 'Salazar'], ['w07', 'Paula', 'Rivero'],
  ['w08', 'Fernanda', 'Ríos'], ['m06', 'Diego', 'Vargas'], ['w09', 'Gabriela', 'Suárez'], ['m07', 'Rodrigo', 'Cáceres'], ['w10', 'Mariela', 'Coca'], ['m08', 'Luis Fernando', 'Soto'],
  ['w11', 'Isabel', 'Torrico'], ['m09', 'Nicolás', 'Aramayo'], ['w12', 'Jimena', 'Rocha'], ['m10', 'Álvaro', 'Chávez'], ['w13', 'Alejandra', 'Pinto'], ['m11', 'Ricardo', 'Peredo'],
  ['w14', 'Carolina', 'Zurita'], ['m12', 'Emmanuel', 'Nina'], ['w15', 'Estefanía', 'Medina'], ['m13', 'Joaquín', 'Mendoza'], ['w16', 'Mónica', 'Aguilar'], ['m14', 'Tomás', 'Villarroel'],
  ['w17', 'Rocío', 'Antezana'], ['m15', 'Fabricio', 'Lima'], ['w18', 'Sofía', 'Claros'], ['m16', 'Ignacio', 'Vera'], ['m17', 'Hernán', 'Gálvez'], ['m18', 'Cristian', 'Patiño'],
  ['m19', 'Matías', 'Escobar'], ['m20', 'Eduardo', 'Saavedra'], ['m21', 'Gonzalo', 'Terrazas'], ['m22', 'Héctor', 'Navia'], ['m23', 'Iván', 'Solíz'], ['m24', 'Julio', 'Camacho'],
  ['m25', 'Leonardo', 'Alcón'], ['m26', 'Manuel', 'Ferrufino'], ['m27', 'Néstor', 'Balderrama'], ['m28', 'Óscar', 'Montaño'], ['m29', 'Pedro', 'Arteaga'], ['m30', 'Raúl', 'Coronado'],
  ['m31', 'Santiago', 'Bravo'], ['m32', 'Teodoro', 'Rojas'],
  ['xw01', 'Andrea', 'Calle'], ['xw02', 'Brenda', 'Mercado'], ['xw03', 'Claudia', 'Vaca'], ['xw04', 'Diana', 'Salvatierra'], ['xw05', 'Elena', 'Fuentes'], ['xw06', 'Fabiola', 'Guzmán'],
  ['xw07', 'Gisela', 'Peña'], ['xw08', 'Helen', 'Ortiz'], ['xw09', 'Ingrid', 'Barrón'], ['xw10', 'Julia', 'Sandoval'], ['xw11', 'Karen', 'Molina'], ['xw12', 'Laura', 'Ibáñez'],
  ['xw13', 'María José', 'Paz'], ['xw14', 'Noelia', 'Orellana'], ['xw15', 'Olga', 'Cruz'], ['xw16', 'Pamela', 'Ayala'], ['xw17', 'Raquel', 'Montes'], ['xw18', 'Silvia', 'Céspedes'],
  ['xw19', 'Tatiana', 'Lara'], ['xw20', 'Úrsula', 'Arnez'], ['xw21', 'Verónica', 'Rivas'], ['xw22', 'Wendy', 'Soria'], ['xw23', 'Ximena', 'Rojas'], ['xw24', 'Yesenia', 'Copa'],
  ['xw25', 'Zulema', 'Quiroga'], ['xw26', 'Adriana', 'Velasco'], ['xw27', 'Beatriz', 'Ugarte'], ['xw28', 'Cecilia', 'Bustos'], ['xw29', 'Dayana', 'Arandia'], ['xw30', 'Evelyn', 'Gamarra'],
  ['xm01', 'Adrián', 'Cuéllar'], ['xm02', 'Benjamín', 'Zeballos'], ['xm03', 'César', 'Quinteros'], ['xm04', 'Daniel', 'Pozo'], ['xm05', 'Ernesto', 'Salinas'], ['xm06', 'Franco', 'Urquidi'],
  ['xm07', 'Gustavo', 'Mercado'], ['xm08', 'Hugo', 'Jaldín'], ['xm09', 'Jaime', 'Ortuño'], ['xm10', 'Lucas', 'Antelo'], ['xm11', 'Mauricio', 'Rivero'], ['xm12', 'Óliver', 'Paredes'],
  ['xm13', 'Patricio', 'Gil'], ['xm14', 'Renato', 'Saucedo'], ['xm15', 'Simón', 'Herbas'],
];
const LOCAL_BANNERS = { 'confetti.jpg': [1800, 1201, 410742], 'bar.jpg': [1800, 1200, 189308], 'lights.jpg': [1800, 1200, 182479] } as const;
const CITIES = ['CB', 'CB', 'CB', 'LP', 'LP', 'SC', 'SC', 'TJ', 'OR', 'CH', 'PT'];

async function create(password: string) {
  const today = todayBo();
  const nowMs = Date.now();
  const now = new Date(nowMs);
  const past = (date: Date) => minDate(date, new Date(nowMs - 3 * MIN));
  const hash = await argon2.hash(password, { type: argon2.argon2id });
  const manifest = loadManifest();
  const assetOf = (key: string): DemoAsset => { const found = manifest[key]; if (!found) throw new Error(`Falta la imagen demo «${key}». Ejecuta primero: npm run demo:assets`); return found; };
  const media = async (key: string, filename: string, uploadedBy: bigint | null = null, createdAt = new Date(nowMs - 90 * DAY)) => {
    const a = assetOf(key);
    return prisma.media_assets.create({ data: { provider: 'CLOUDINARY', public_id: a.publicId, url: a.url, mime_type: a.mime, size_bytes: BigInt(a.bytes), width: a.width, height: a.height, original_filename: filename, resource_type: 'image', uploaded_by: uploadedBy, created_at: createdAt } });
  };

  /* ---------- Cuentas ---------- */
  let ciSeq = 6120450;
  async function account(email: string, first: string, last: string, photo: string, options: { admin?: boolean; ci?: string; createdDaysAgo?: number; lastLoginHoursAgo?: number } = {}): Promise<User> {
    const created = new Date(nowMs - (options.createdDaysAgo ?? between(40, 160)) * DAY);
    const user = await prisma.users.create({ data: {
      keycloak_id: randomUUID(), password_hash: hash, global_role: options.admin ? 'ADMIN' : 'USER', first_name: first, last_name: last, email,
      document_number: options.ci ?? `${ciSeq++} ${pick(CITIES)}`, phone: `7${between(1000000, 9999999)}`, status: 'ACTIVE',
      terms_accepted_at: created, email_verified_at: created, created_at: created, updated_at: created,
      last_login_at: options.lastLoginHoursAgo !== undefined ? new Date(nowMs - options.lastLoginHoursAgo * HOUR) : new Date(nowMs - between(2, 400) * HOUR),
    }, select: { id: true, email: true, first_name: true, last_name: true, document_number: true } });
    const asset = await media(`face:${photo}`, `foto-${slug(first)}.jpg`, user.id, created);
    await prisma.users.update({ where: { id: user.id }, data: { profile_photo_asset_id: asset.id } });
    await prisma.profile_photo_changes.create({ data: { user_id: user.id, new_asset_id: asset.id, actor_user_id: user.id, mode: 'INITIAL', created_at: created } });
    return user;
  }

  const admin = await account('admin@qpass.dev', 'Mariana', 'Céspedes', 'mariana', { admin: true, ci: '4100001 LP', createdDaysAgo: 200, lastLoginHoursAgo: 1 });
  const people = {
    organizer: await account('organizer@qpass.dev', 'Olivia', 'Prado', 'olivia', { ci: '4100003 CB', createdDaysAgo: 180 }),
    access: await account('supervisor.access@qpass.dev', 'Samuel', 'Arancibia', 'samuel', { ci: '4100004 CB', createdDaysAgo: 170, lastLoginHoursAgo: 2 }),
    wristbands: await account('supervisor.wristbands@qpass.dev', 'Sofía', 'Delgado', 'sofia', { ci: '4100005 CB', createdDaysAgo: 170, lastLoginHoursAgo: 3 }),
    recharger: await account('recharger@qpass.dev', 'René', 'Villca', 'rene', { ci: '4100006 CB', createdDaysAgo: 165, lastLoginHoursAgo: 2 }),
    juan: await account('juan.recargas@qpass.dev', 'Juan', 'Pérez', 'juan', { ci: '4100010 CB', createdDaysAgo: 120, lastLoginHoursAgo: 4 }),
    refunds: await account('refunds@qpass.dev', 'Rita', 'Montaño', 'rita', { ci: '4100009 CB', createdDaysAgo: 160, lastLoginHoursAgo: 5 }),
    drinksRep: await account('business@qpass.dev', 'Bruno', 'Salinas', 'bruno', { ci: '4100007 LP', createdDaysAgo: 150, lastLoginHoursAgo: 6 }),
    burgerRep: await account('burger@qpass.dev', 'Valeria', 'Quiroga', 'valeria', { ci: '4100011 SC', createdDaysAgo: 140 }),
    cafeRep: await account('cafe@qpass.dev', 'Andrea', 'Lozano', 'andrea', { ci: '4100013 CB', createdDaysAgo: 130 }),
    helena: await account('helper@qpass.dev', 'Helena', 'Paredes', 'helena', { ci: '4100008 CB', createdDaysAgo: 140, lastLoginHoursAgo: 2 }),
    diego: await account('diego.ayudante@qpass.dev', 'Diego', 'Fernández', 'diego', { ci: '4100012 CB', createdDaysAgo: 120, lastLoginHoursAgo: 3 }),
    kevin: await account('kevin.ayudante@qpass.dev', 'Kevin', 'Rojas', 'kevin', { ci: '4100014 CB', createdDaysAgo: 90 }),
    victor: await account('victor.ayudante@qpass.dev', 'Víctor Hugo', 'Lazo', 'm33', { ci: '4100015 CB', createdDaysAgo: 90 }),
  };
  const ana = await account('asistente@qpass.dev', 'Ana', 'Rojas', 'ana', { ci: '7845120 LP', createdDaysAgo: 150, lastLoginHoursAgo: 1 });
  const pablo = await account('user@qpass.dev', 'Pablo', 'Herrera', 'pablo', { ci: '4100002 CB', createdDaysAgo: 100 });
  const crowd: User[] = [];
  for (const [photo, first, last] of CROWD) crowd.push(await account(`${slug(first)}.${slug(last)}@demo.qpass.dev`, first, last, photo));
  const [carla, lucia, mateo, valentina, sebastian, camila, andres, daniela, gabriel, natalia, jorge, paula, fernanda, diegoV] = crowd;
  const brenda = crowd.find(u => u.first_name === 'Brenda')!;
  const extras = crowd.slice(14);

  /* ---------- Recursos compartidos ---------- */
  const bankQr = await media('file:bank-qr-uma', 'qr-cobro-qpass.png', admin.id, new Date(nowMs - 120 * DAY));
  const receipts: Record<string, bigint> = {};
  for (const name of ['receipt-100', 'receipt-160', 'receipt-180', 'receipt-80', 'receipt-300', 'receipt-220', 'receipt-generic-a', 'receipt-generic-b', 'receipt-generic-c']) {
    const a = assetOf(`receipt:${name}`);
    receipts[name] = (await prisma.media_assets.create({ data: { provider: 'CLOUDINARY', public_id: a.publicId, url: a.url, mime_type: a.mime, size_bytes: BigInt(a.bytes), width: a.width, height: a.height, original_filename: `comprobante-${name.replace('receipt-', '')}.png`, resource_type: 'image' } })).id;
  }
  const orgs = {
    uma: await prisma.organizations.create({ data: { name: 'QPass Producciones', tax_id: '1023456027', contact_email: 'eventos@qpass.dev', contact_phone: '44251100', created_at: new Date(nowMs - 365 * DAY) } }),
    altiplano: await prisma.organizations.create({ data: { name: 'Altiplano Live SRL', tax_id: '2087731015', contact_email: 'produccion@altiplanolive.demo', contact_phone: '22780045', created_at: new Date(nowMs - 200 * DAY) } }),
    sucre: await prisma.organizations.create({ data: { name: 'Fundación Cultural Sucre', tax_id: '3011429018', contact_email: 'agenda@culturalsucre.demo', contact_phone: '46440912', created_at: new Date(nowMs - 150 * DAY) } }),
  };
  await prisma.organization_members.create({ data: { organization_id: orgs.altiplano.id, user_id: people.organizer.id, role: 'REPRESENTATIVE', created_at: new Date(nowMs - 120 * DAY) } });
  const audit = (eventId: bigint | null, actor: bigint, action: string, entityType: string, entityId: bigint | null, createdAt: Date, metadata: Record<string, unknown> = {}, extra: { assignmentId?: bigint | null; reason?: string | null; result?: 'SUCCESS' | 'DENIED' } = {}) =>
    prisma.audit_logs.create({ data: { event_id: eventId, actor_user_id: actor, actor_assignment_id: extra.assignmentId ?? null, action_type: action, entity_type: entityType, entity_id: entityId, result: extra.result ?? 'SUCCESS', reason: extra.reason ?? null, metadata: metadata as Prisma.InputJsonValue, created_at: createdAt } });

  /* ---------- Negocios, tiendas y productos (catálogo del negocio, reutilizado por evento) ---------- */
  const drinks = await prisma.businesses.create({ data: { name: 'Urban Drinks', created_at: new Date(nowMs - 300 * DAY) } });
  const burger = await prisma.businesses.create({ data: { name: 'Urban Burger', created_at: new Date(nowMs - 300 * DAY) } });
  const cafe = await prisma.businesses.create({ data: { name: 'Café Andino', created_at: new Date(nowMs - 200 * DAY) } });
  await prisma.business_memberships.createMany({ data: [
    { business_id: drinks.id, user_id: people.drinksRep.id, role: 'BUSINESS_USER' }, { business_id: drinks.id, user_id: people.helena.id, role: 'HELPER' }, { business_id: drinks.id, user_id: people.victor.id, role: 'HELPER' },
    { business_id: burger.id, user_id: people.burgerRep.id, role: 'BUSINESS_USER' }, { business_id: burger.id, user_id: people.diego.id, role: 'HELPER' },
    { business_id: cafe.id, user_id: people.cafeRep.id, role: 'BUSINESS_USER' }, { business_id: cafe.id, user_id: people.kevin.id, role: 'HELPER' },
  ] });
  const store = async (businessId: bigint, name: string) => prisma.stores.create({ data: { business_id: businessId, name, created_at: new Date(nowMs - 250 * DAY) } });
  const central = await store(drinks.id, 'Barra Central'), vip = await store(drinks.id, 'Barra VIP'), truck = await store(burger.id, 'Food Truck Norte'), cafeStand = await store(cafe.id, 'Stand Café Andino');
  const product = async (businessId: bigint, name: string, price: number, description: string): Promise<Product> => ({ ...(await prisma.products.create({ data: { business_id: businessId, name, base_price: price, description, created_at: new Date(nowMs - 250 * DAY) } })), name, price });
  const P = {
    coca: await product(drinks.id, 'Coca-Cola 500 ml', 15, 'Gaseosa fría'), agua: await product(drinks.id, 'Agua sin gas 600 ml', 10, 'Botella sellada'),
    limonada: await product(drinks.id, 'Limonada natural', 18, 'Vaso de 500 ml'), cerveza: await product(drinks.id, 'Cerveza artesanal', 25, 'Lata 473 ml · solo mayores de 18'),
    energy: await product(drinks.id, 'Bebida energizante', 22, 'Lata 250 ml'), mojito: await product(drinks.id, 'Mojito sin alcohol', 30, 'Menta, limón y soda'),
    clasica: await product(burger.id, 'Hamburguesa clásica', 45, 'Carne, queso, tomate y salsa de la casa'), doble: await product(burger.id, 'Hamburguesa doble', 60, 'Doble carne y doble queso'),
    papas: await product(burger.id, 'Papas fritas', 20, 'Porción mediana'), salchipapa: await product(burger.id, 'Salchipapa', 25, 'Con salsas'), veggie: await product(burger.id, 'Burger veggie', 50, 'Medallón de quinua'),
    americano: await product(cafe.id, 'Café americano', 12, 'Café de los Yungas'), capuccino: await product(cafe.id, 'Capuccino', 18, 'Con leche espumada'),
    chocolate: await product(cafe.id, 'Chocolate caliente', 15, 'Cacao del Beni'), saltena: await product(cafe.id, 'Salteña de pollo', 10, 'Horneada del día'), brownie: await product(cafe.id, 'Brownie', 14, 'Con nueces'),
  };
  const drinksMenu = [P.coca, P.agua, P.limonada, P.cerveza, P.energy, P.mojito], burgerMenu = [P.clasica, P.doble, P.papas, P.salchipapa, P.veggie], cafeMenu = [P.americano, P.capuccino, P.chocolate, P.saltena, P.brownie];
  await prisma.store_products.createMany({ data: [...[central, vip].flatMap(s => drinksMenu.map(p => ({ store_id: s.id, product_id: p.id }))), ...burgerMenu.map(p => ({ store_id: truck.id, product_id: p.id })), ...cafeMenu.map(p => ({ store_id: cafeStand.id, product_id: p.id }))] });
  await prisma.store_products.update({ where: { store_id_product_id: { store_id: vip.id, product_id: P.cerveza.id } }, data: { price_override: 30 } });
  const priceAt = (storeId: bigint, p: Product) => storeId === vip.id && p.id === P.cerveza.id ? 30 : p.price;

  /* Fotos de la portada (apps/web/public/assets/landing) para los eventos más antiguos: las sirve la propia web, así que
     la URL es relativa. La base solo admite CLOUDINARY/GCS como proveedor; el public_id «local/…» no existe en Cloudinary,
     por lo que la limpieza de medios (npm run media:clean) nunca lo toca. */
  const localBanner = (file: keyof typeof LOCAL_BANNERS, createdAt: Date) => {
    const [width, height, bytes] = LOCAL_BANNERS[file];
    return prisma.media_assets.create({ data: { provider: 'CLOUDINARY', public_id: `local/landing/${file}`, url: `/assets/landing/${file}`, mime_type: 'image/jpeg', size_bytes: BigInt(bytes), width, height, original_filename: `banner-${file}`, resource_type: 'image', uploaded_by: admin.id, created_at: createdAt } });
  };

  /* ---------- Constructores ---------- */
  type DaySpec = { ymd: string; name: string; from: [number, number]; to: [number, number]; overnight?: boolean };
  async function makeEvent(spec: { name: string; description: string; org: bigint; location: string; venue: string; address: string; lat: number; lng: number; capacity: number; mode: 'VIRTUAL_QR' | 'PHYSICAL_WRISTBAND'; cutoff?: Date; colors: [string, string]; asset?: string; banner?: keyof typeof LOCAL_BANNERS; days: DaySpec[]; types: { name: string; price: number; quota: number; days: number[]; description: string; saleEnd?: Date; inactive?: boolean }[]; cancelled?: { at: Date; reason: string }; createdAt: Date; expireAt?: Date }): Promise<Ev> {
    const days = spec.days.map(d => ({ ...d, start: at(d.ymd, ...d.from), end: at(d.overnight ? addDays(d.ymd, 1) : d.ymd, ...d.to) }));
    const start = days[0].start, end = days[days.length - 1].end;
    const banner = spec.banner ? await localBanner(spec.banner, spec.createdAt) : await media(`banner:${spec.asset}`, `banner-${spec.asset}.jpg`, admin.id, spec.createdAt);
    const logo = spec.asset ? await media(`file:logo-${spec.asset}`, `logo-${spec.asset}.png`, admin.id, spec.createdAt) : null;
    const status = spec.cancelled ? 'CANCELADO' : nowMs >= +end ? 'FINALIZADO' : nowMs >= +start ? 'ACTIVO' : 'PROGRAMADO';
    const event = await prisma.events.create({ data: {
      organization_id: spec.org, name: spec.name, description: spec.description, start_at: start, end_at: end, location: spec.location, venue_name: spec.venue, address: spec.address,
      latitude: spec.lat, longitude: spec.lng, max_capacity: spec.capacity, access_mode: spec.mode, wristband_cutoff_at: spec.cutoff ?? null, primary_color: spec.colors[0], accent_color: spec.colors[1],
      banner_asset_id: banner.id, logo_asset_id: logo?.id ?? null, bank_qr_asset_id: bankQr.id,
      bank_instructions: 'Escanea el QR con la app de tu banco, paga el total exacto y sube la captura del comprobante. En la glosa escribe la referencia de tu orden (QP-…). Administración lo revisa en menos de 24 horas.',
      status, points_expire_at: spec.expireAt ?? plus(end, 30 * DAY), created_at: spec.createdAt, updated_at: spec.createdAt,
    } });
    const dayRows = [];
    for (const d of days) dayRows.push(await prisma.event_days.create({ data: { event_id: event.id, day_date: dateOnly(d.ymd), name: d.name, start_at: d.start, end_at: d.end, created_at: spec.createdAt } }));
    const types: Ev['types'] = {};
    for (const t of spec.types) {
      const row = await prisma.ticket_types.create({ data: { event_id: event.id, name: t.name, description: t.description, price: t.price, quota: t.quota, is_active: !t.inactive, sale_start_at: plus(spec.createdAt, 2 * HOUR), sale_end_at: t.saleEnd ?? start, created_at: spec.createdAt } });
      await prisma.ticket_type_days.createMany({ data: t.days.map(i => ({ ticket_type_id: row.id, event_day_id: dayRows[i].id })) });
      types[t.name] = { id: row.id, price: t.price, days: t.days };
    }
    await audit(event.id, admin.id, 'EVENTO_CREADO', 'EVENT', event.id, spec.createdAt, { days: days.length, ticketTypes: spec.types.length });
    if (spec.cancelled) await audit(event.id, admin.id, 'EVENTO_ESTADO', 'EVENT', event.id, spec.cancelled.at, { from: 'PROGRAMADO', to: 'CANCELADO' }, { reason: spec.cancelled.reason });
    return { id: event.id, name: spec.name, start, end, days: dayRows, types };
  }

  const assign = async (ev: Ev, user: User, role: string, options: { scope?: string; canPay?: boolean; from?: Date; until?: Date; dayIndexes?: number[]; at?: Date } = {}): Promise<Operator> => {
    const when = options.at ?? minDate(plus(ev.start, -20 * DAY), new Date(nowMs - 2 * DAY));
    const row = await prisma.event_assignments.create({ data: { event_id: ev.id, user_id: user.id, role, scope: options.scope ?? null, can_pay_settlements: !!options.canPay, active_from: options.from ?? null, active_until: options.until ?? null, start_date: when, created_at: when } });
    if (options.dayIndexes?.length) await prisma.event_assignment_days.createMany({ data: options.dayIndexes.map(i => ({ assignment_id: row.id, event_day_id: ev.days[i].id })) });
    if (role !== 'BUSINESS_USER' && role !== 'HELPER') await audit(ev.id, admin.id, 'PERSONAL_ASIGNADO', 'EVENT_ASSIGNMENT', row.id, when, { userId: user.id.toString(), role, scope: options.scope ?? null });
    return { id: user.id, assignment: row.id };
  };
  type Staff = { drinksRep: Operator; burgerRep?: Operator; cafeRep?: Operator; helena: Operator; diego?: Operator; kevin?: Operator; victor?: Operator };
  async function joinBusinesses(ev: Ev, options: { burger?: boolean; cafe?: boolean; vip?: boolean }): Promise<Staff> {
    const businesses = [drinks, ...(options.burger ? [burger] : []), ...(options.cafe ? [cafe] : [])];
    await prisma.event_businesses.createMany({ data: businesses.map(b => ({ event_id: ev.id, business_id: b.id })) });
    await prisma.event_stores.createMany({ data: [central, ...(options.vip ? [vip] : []), ...(options.burger ? [truck] : []), ...(options.cafe ? [cafeStand] : [])].map(s => ({ event_id: ev.id, store_id: s.id })) });
    const when = minDate(plus(ev.start, -18 * DAY), new Date(nowMs - 2 * DAY));
    const helper = async (user: User, storeId: bigint) => { const op = await assign(ev, user, 'HELPER', { at: when }); await prisma.helper_assignments.create({ data: { user_id: user.id, event_id: ev.id, store_id: storeId, start_date: when } }); return op; };
    const staff: Staff = { drinksRep: await assign(ev, people.drinksRep, 'BUSINESS_USER', { at: when }), helena: await helper(people.helena, central.id) };
    if (options.vip) staff.victor = await helper(people.victor, vip.id);
    if (options.burger) { staff.burgerRep = await assign(ev, people.burgerRep, 'BUSINESS_USER', { at: when }); staff.diego = await helper(people.diego, truck.id); }
    if (options.cafe) { staff.cafeRep = await assign(ev, people.cafeRep, 'BUSINESS_USER', { at: when }); staff.kevin = await helper(people.kevin, cafeStand.id); }
    for (const b of businesses) await audit(ev.id, admin.id, 'NEGOCIO_ASOCIADO', 'BUSINESS', b.id, when, { business: b.name });
    return staff;
  }

  /* Órdenes con comprobante; aprobadas, pendientes de revisión o rechazadas. */
  const genericReceipts = ['receipt-generic-a', 'receipt-generic-b', 'receipt-generic-c'];
  async function order(ev: Ev, buyer: User, items: { type: string; holder?: User; email?: string; name?: string }[], createdAt: Date, status: 'APROBADA' | 'PENDIENTE_APROBACION' | 'RECHAZADA' | 'EXPIRADA' | 'ESPERANDO_PAGO', mode: 'PHYSICAL' | 'VIRTUAL', options: { receipt?: string; rejection?: string; expiresAt?: Date } = {}) {
    const total = items.reduce((sum, item) => sum + ev.types[item.type].price, 0);
    const reviewedAt = plus(createdAt, between(40, 300) * MIN);
    const uploadedAt = plus(createdAt, between(4, 25) * MIN);
    const row = await prisma.orders.create({ data: { event_id: ev.id, buyer_user_id: buyer.id, status, reserved_quantity: items.length, total_amount: total, reservation_expires_at: options.expiresAt ?? plus(createdAt, 30 * MIN), created_at: createdAt, updated_at: status === 'APROBADA' || status === 'RECHAZADA' ? reviewedAt : status === 'PENDIENTE_APROBACION' ? uploadedAt : createdAt } });
    if (status !== 'EXPIRADA' && status !== 'ESPERANDO_PAGO') {
      await prisma.payment_receipts.create({ data: { order_id: row.id, asset_id: receipts[options.receipt ?? pick(genericReceipts)], created_at: uploadedAt, ...(status === 'APROBADA' ? { reviewed_by: admin.id, reviewed_at: reviewedAt, approved: true } : status === 'RECHAZADA' ? { reviewed_by: admin.id, reviewed_at: reviewedAt, approved: false, rejection_reason: options.rejection } : {}) } });
    }
    const ticketStatus = status === 'APROBADA' ? 'VALIDA' : status === 'PENDIENTE_APROBACION' || status === 'ESPERANDO_PAGO' ? 'PENDIENTE' : 'CANCELADA';
    const tickets = [];
    for (const item of items) tickets.push(await prisma.tickets.create({ data: { order_id: row.id, event_id: ev.id, ticket_type_id: ev.types[item.type].id, beneficiary_user_id: item.holder?.id ?? null, beneficiary_email: item.holder?.email ?? item.email!, beneficiary_name: item.holder ? `${item.holder.first_name} ${item.holder.last_name}` : item.name!, unit_price_snapshot: ev.types[item.type].price, status: ticketStatus, access_mode: status === 'APROBADA' ? mode : null, created_at: createdAt, updated_at: status === 'APROBADA' ? reviewedAt : createdAt } }));
    if (status === 'APROBADA') await audit(ev.id, admin.id, 'PAGO_APROBADO', 'ORDER', row.id, reviewedAt, { tickets: items.length, total: total.toFixed(2) });
    if (status === 'RECHAZADA') await audit(ev.id, admin.id, 'ORDER_REJECTED', 'ORDER', row.id, reviewedAt, { tickets: items.length, total: total.toFixed(2) }, { reason: options.rejection });
    return { orderId: row.id, tickets, total };
  }
  const credentials = new CredentialsService(prisma as any);
  const virtualPass = async (ev: Ev, ticketIds: bigint[]) => { if (ticketIds.length) await prisma.$transaction(tx => credentials.issueVirtualForTickets(tx, ticketIds, ev.id)); };
  const credentialOf = async (ticketId: bigint) => (await prisma.access_credentials.findFirstOrThrow({ where: { ticket_id: ticketId, status: 'ACTIVO' }, select: { id: true, public_code: true } }));

  /* Billeteras y ledger: el saldo es la suma de movimientos, igual que en la API. */
  const walletIds = new Map<string, bigint>(), balances = new Map<string, number>();
  const wkey = (user: bigint, event: bigint) => `${user}:${event}`;
  async function ledger(input: { user: bigint; event: bigint; type: string; amount: number; operator?: bigint | null; at: Date; cash?: bigint | null; reason?: string | null; related?: bigint; support?: bigint }) {
    const k = wkey(input.user, input.event);
    if (!walletIds.has(k)) walletIds.set(k, (await prisma.event_wallets.create({ data: { user_id: input.user, event_id: input.event, created_at: input.at, updated_at: input.at } })).id);
    const row = await prisma.wallet_transactions.create({ data: { user_id: input.user, event_id: input.event, wallet_id: walletIds.get(k)!, type: input.type, amount: dec(input.amount.toFixed(2)), operator_id: input.operator ?? null, cash_session_id: input.cash ?? null, reason: input.reason ?? null, related_transaction_id: input.related ?? null, support_ticket_id: input.support ?? null, operation_key: ['RECARGA', 'COMPRA', 'DEVOLUCION', 'REVERSION'].includes(input.type) ? randomUUID() : null, created_at: input.at } });
    balances.set(k, Math.round(((balances.get(k) ?? 0) + input.amount) * 100) / 100);
    return row.id;
  }
  const balance = (user: bigint, event: bigint) => balances.get(wkey(user, event)) ?? 0;

  /* Cajas de efectivo. */
  const openCash = async (ev: Ev, operator: Operator, role: 'RECARGADOR' | 'REFUND_OPERATOR', when: Date, float = 0) => {
    const id = (await prisma.cash_sessions.create({ data: { event_id: ev.id, operator_user_id: operator.id, role, opened_at: when, opening_float: float, created_at: when, updated_at: when } })).id;
    if (float) await audit(ev.id, operator.id, 'CAJA_FONDO_INICIAL', 'CASH_SESSION', id, plus(when, MIN), { from: '0.00', to: float.toFixed(2) }, { assignmentId: operator.assignment });
    return id;
  };
  async function closeCash(ev: Ev, operator: Operator, sessionId: bigint, when: Date, countedDelta: number, notes: string | null, review?: { decision: 'CLOSED' | 'REVIEWED'; notes: string | null; at: Date }) {
    const summary = await cashSummary(prisma as any, sessionId);
    const expected = dec(summary.expected), declared = expected.plus(countedDelta);
    await prisma.cash_sessions.update({ where: { id: sessionId }, data: { status: review ? review.decision : 'SUBMITTED', closed_at: when, expected_amount: expected, declared_amount: declared, difference: declared.minus(expected), notes, reviewed_by: review ? admin.id : null, reviewed_at: review?.at ?? null, review_notes: review?.notes ?? null, updated_at: review?.at ?? when } });
    await audit(ev.id, operator.id, 'CAJA_CERRADA', 'CASH_SESSION', sessionId, when, { expected: expected.toFixed(2), declared: declared.toFixed(2), difference: declared.minus(expected).toFixed(2) }, { assignmentId: operator.assignment, reason: notes });
    if (review) await audit(ev.id, admin.id, review.decision === 'CLOSED' ? 'CAJA_APROBADA' : 'CAJA_OBSERVADA', 'CASH_SESSION', sessionId, review.at, {}, { reason: review.notes });
  }

  /* Inventario con historial (INITIAL, RESTOCK, ADJUSTMENT, CORRECTION, SALE). */
  const inventory = new Map<string, { id: bigint; qty: number }>();
  const ikey = (event: bigint, storeId: bigint, productId: bigint) => `${event}:${storeId}:${productId}`;
  async function initStock(ev: Ev, storeId: bigint, product: Product, qty: number, threshold: number, actor: User, when: Date) {
    const row = await prisma.store_inventory.create({ data: { event_id: ev.id, store_id: storeId, product_id: product.id, stock_quantity: qty, low_stock_threshold: threshold, created_at: when, updated_at: when } });
    await prisma.inventory_movements.create({ data: { inventory_id: row.id, type: 'INITIAL', quantity_delta: qty, quantity_after: qty, actor_user_id: actor.id, reason: 'Stock inicial cargado por el negocio', created_at: when } });
    await audit(ev.id, actor.id, 'STOCK_INITIAL', 'STORE_INVENTORY', row.id, when, { storeId: storeId.toString(), productId: product.id.toString(), after: qty });
    inventory.set(ikey(ev.id, storeId, product.id), { id: row.id, qty });
  }
  async function moveStock(ev: Ev, storeId: bigint, product: Product, type: 'RESTOCK' | 'ADJUSTMENT' | 'CORRECTION' | 'SALE', quantity: number, actor: bigint, when: Date, reason: string | null, saleId?: bigint) {
    const row = inventory.get(ikey(ev.id, storeId, product.id));
    if (!row) return;
    const next = type === 'CORRECTION' ? quantity : row.qty + quantity;
    await prisma.store_inventory.update({ where: { id: row.id }, data: { stock_quantity: next, updated_at: when } });
    await prisma.inventory_movements.create({ data: { inventory_id: row.id, type, quantity_delta: next - row.qty, quantity_after: next, actor_user_id: actor, sale_id: saleId ?? null, reason, created_at: when } });
    if (type !== 'SALE') await audit(ev.id, actor, `STOCK_${type}`, 'STORE_INVENTORY', row.id, when, { storeId: storeId.toString(), productId: product.id.toString(), before: row.qty, after: next }, { reason });
    row.qty = next;
  }

  /* Operaciones del personal. */
  async function recharge(ev: Ev, user: User, amount: number, operator: Operator, cash: bigint, when: Date, code: string) {
    const id = await ledger({ user: user.id, event: ev.id, type: 'RECARGA', amount, operator: operator.id, cash, at: when, reason: `Credencial ${code}` });
    await audit(ev.id, operator.id, 'RECARGA', 'WALLET_TRANSACTION', id, when, { amount: amount.toFixed(2), cashSessionId: cash.toString(), userId: user.id.toString() }, { assignmentId: operator.assignment });
    return id;
  }
  async function reverseRecharge(ev: Ev, user: User, original: bigint, amount: number, operator: Operator, cash: bigint, when: Date, reason: string) {
    const id = await ledger({ user: user.id, event: ev.id, type: 'REVERSION', amount: -amount, operator: operator.id, cash, at: when, reason, related: original });
    await audit(ev.id, operator.id, 'RECARGA_REVERTIDA', 'WALLET_TRANSACTION', id, when, { amount: amount.toFixed(2), originalId: original.toString() }, { assignmentId: operator.assignment, reason });
  }
  async function refund(ev: Ev, user: User, amount: number, operator: Operator, cash: bigint, when: Date) {
    if (amount <= 0) return;
    const id = await ledger({ user: user.id, event: ev.id, type: 'DEVOLUCION', amount: -amount, operator: operator.id, cash, at: when, reason: 'Entrega presencial en efectivo' });
    await prisma.refunds.create({ data: { event_id: ev.id, user_id: user.id, operator_id: operator.id, amount, wallet_transaction_id: id, created_at: when } });
    await audit(ev.id, operator.id, 'DEVOLUCION', 'WALLET_TRANSACTION', id, when, { amount: amount.toFixed(2), cashSessionId: cash.toString(), userId: user.id.toString() }, { assignmentId: operator.assignment });
  }
  async function sale(ev: Ev, storeId: bigint, helper: Operator, buyer: User, wanted: [Product, number][], when: Date, credentialId: bigint) {
    const items = wanted.map(([p, q]) => { const stock = inventory.get(ikey(ev.id, storeId, p.id)); return [p, stock ? Math.min(q, stock.qty) : q] as [Product, number]; }).filter(([, q]) => q > 0);
    if (!items.length) return null;
    const total = items.reduce((sum, [p, q]) => sum + priceAt(storeId, p) * q, 0);
    if (balance(buyer.id, ev.id) < total) return null;
    const tx = await ledger({ user: buyer.id, event: ev.id, type: 'COMPRA', amount: -total, operator: helper.id, at: when, reason: `Venta en tienda` });
    const row = await prisma.sales.create({ data: { event_id: ev.id, store_id: storeId, helper_id: helper.id, buyer_user_id: buyer.id, credential_id: credentialId, wallet_transaction_id: tx, total, created_at: when } });
    await prisma.sale_items.createMany({ data: items.map(([p, q]) => ({ sale_id: row.id, product_id: p.id, quantity: q, unit_price_snapshot: priceAt(storeId, p), subtotal: priceAt(storeId, p) * q })) });
    for (const [p, q] of items) await moveStock(ev, storeId, p, 'SALE', -q, helper.id, when, null, row.id);
    await audit(ev.id, helper.id, 'VENTA', 'SALE', row.id, when, { storeId: storeId.toString(), total: total.toFixed(2), items: items.length }, { assignmentId: helper.assignment });
    return row.id;
  }
  const presence = new Map<string, { day: bigint; user: bigint; event: bigint; status: string; at: Date }>();
  async function door(ev: Ev, dayIndex: number, user: User, credentialId: bigint, supervisor: Operator, action: 'ENTRY' | 'EXIT', when: Date, denied?: string) {
    const day = ev.days[dayIndex];
    const log = await prisma.access_logs.create({ data: { event_id: ev.id, event_day_id: day.id, user_id: user.id, credential_id: credentialId, supervisor_id: supervisor.id, action, result: denied ? 'DENIED' : 'AUTHORIZED', reason: denied ?? null, created_at: when } });
    if (!denied) presence.set(`${day.id}:${user.id}`, { day: day.id, user: user.id, event: ev.id, status: action === 'ENTRY' ? 'DENTRO' : 'FUERA', at: when });
    await audit(ev.id, supervisor.id, denied ? (action === 'ENTRY' ? 'ENTRADA_RECHAZADA' : 'SALIDA_RECHAZADA') : (action === 'ENTRY' ? 'ENTRADA_CONFIRMADA' : 'SALIDA_CONFIRMADA'), denied ? 'ACCESS_CREDENTIAL' : 'ACCESS_LOG', denied ? credentialId : log.id, when, { eventDayId: day.id.toString(), userId: user.id.toString() }, { assignmentId: supervisor.assignment, result: denied ? 'DENIED' : 'SUCCESS', reason: denied ?? null });
  }
  const DIA_NO_AUTORIZADO = 'Acceso denegado: la entrada no incluye esta jornada del evento.';
  const MANILLA_INVALIDADA = 'Credencial invalidada: la manilla fue reemplazada.';
  const YA_DENTRO = 'La persona ya figura dentro del evento en esta jornada.';
  async function supportTicket(user: User, eventId: bigint | null, category: string, subject: string, description: string, createdAt: Date, resolution?: { status: 'IN_REVIEW' | 'RESOLVED' | 'CLOSED'; note: string; at: Date }) {
    const [{ id }] = await prisma.$queryRaw<{ id: bigint }[]>`SELECT nextval(pg_get_serial_sequence('support_tickets', 'id')) AS id`;
    const row = await prisma.support_tickets.create({ data: { id, code: `SUP-${id.toString().padStart(6, '0')}`, user_id: user.id, event_id: eventId, category, subject, description, status: resolution?.status ?? 'OPEN', admin_note: resolution?.note ?? null, resolved_by: resolution && resolution.status !== 'IN_REVIEW' ? admin.id : null, resolved_at: resolution && resolution.status !== 'IN_REVIEW' ? resolution.at : null, created_at: createdAt, updated_at: resolution?.at ?? createdAt } });
    if (resolution) await audit(eventId, admin.id, 'SOPORTE_ESTADO', 'SUPPORT_TICKET', row.id, resolution.at, { code: row.code, to: resolution.status }, { reason: resolution.note });
    return row;
  }
  async function settlement(ev: Ev, business: { id: bigint; name: string }, requester: User, requestedAt: Date, flow: { approvedAt?: Date; paid?: { at: Date; by: { id: bigint; assignment: bigint | null }; cash: bigint | null }; adjust?: { amount: number; reason: string; at: Date } } = {}) {
    const [row] = await prisma.$queryRaw<{ count: number; total: Prisma.Decimal | null; first: Date | null }[]>`SELECT COUNT(*)::int AS count, SUM(s.total) AS total, MIN(s.created_at) AS first FROM sales s JOIN stores st ON st.id = s.store_id WHERE s.event_id = ${ev.id} AND st.business_id = ${business.id}`;
    const [{ id }] = await prisma.$queryRaw<{ id: bigint }[]>`SELECT nextval(pg_get_serial_sequence('business_settlements', 'id')) AS id`;
    const gross = dec(row.total ?? 0), adjustment = dec(flow.adjust?.amount ?? 0), net = gross.plus(adjustment);
    const created = await prisma.business_settlements.create({ data: { id, code: `LIQ-${id.toString().padStart(6, '0')}`, event_id: ev.id, business_id: business.id, status: 'PENDING', period_start: null, period_end: requestedAt, sales_count: row.count, gross_points: gross, points_per_bob: 1, gross_amount: gross, adjustments_amount: adjustment, adjustments_reason: flow.adjust?.reason ?? null, adjusted_by: flow.adjust ? admin.id : null, adjusted_at: flow.adjust?.at ?? null, net_payable: net, requested_by: requester.id, requested_at: requestedAt, created_at: requestedAt, updated_at: requestedAt } });
    await audit(ev.id, requester.id, 'LIQUIDACION_SOLICITADA', 'SETTLEMENT', created.id, requestedAt, { code: created.code, net: gross.toFixed(2), sales: row.count });
    if (flow.adjust) await audit(ev.id, admin.id, 'LIQUIDACION_AJUSTADA', 'SETTLEMENT', created.id, flow.adjust.at, { code: created.code, amount: adjustment.toFixed(2) }, { reason: flow.adjust.reason });
    if (flow.approvedAt) {
      await prisma.business_settlements.update({ where: { id: created.id }, data: { status: 'APPROVED', reviewed_by: admin.id, reviewed_at: flow.approvedAt, updated_at: flow.approvedAt } });
      await audit(ev.id, admin.id, 'LIQUIDACION_APROBADA', 'SETTLEMENT', created.id, flow.approvedAt, { code: created.code, net: net.toFixed(2) });
    }
    if (flow.paid) {
      await prisma.business_settlements.update({ where: { id: created.id }, data: { status: 'PAID', paid_by: flow.paid.by.id, paid_at: flow.paid.at, recipient_user_id: requester.id, recipient_name_snapshot: `${requester.first_name} ${requester.last_name}`, recipient_ci_snapshot: requester.document_number, cash_session_id: flow.paid.cash, updated_at: flow.paid.at } });
      await audit(ev.id, flow.paid.by.id, 'LIQUIDACION_PAGADA', 'SETTLEMENT', created.id, flow.paid.at, { code: created.code, amount: net.toFixed(2) }, { assignmentId: flow.paid.by.assignment });
    }
    return { ...created, net };
  }

  /** Imprime un lote de QR físicos y entrega una manilla a cada entrada. Devuelve usuario → credencial. */
  async function issueWristbands(ev: Ev, entries: { user: User; ticket: bigint }[], supervisor: Operator, when: (i: number) => Date) {
    const batch = await credentials.createBatch({ user: { id: admin.id.toString(), globalRole: 'ADMIN' } }, ev.id, entries.length + 6, 10, 30);
    const printedAt = plus(ev.start, -2 * DAY);
    await prisma.qr_batches.update({ where: { id: BigInt(batch.id) }, data: { created_at: printedAt } });
    await audit(ev.id, admin.id, 'QR_LOTE_GENERADO', 'QR_BATCH', BigInt(batch.id), printedAt, { quantity: entries.length + 6, sizeMm: 30 });
    const printed = await prisma.access_credentials.findMany({ where: { event_id: ev.id, type: 'PHYSICAL' }, orderBy: { id: 'asc' }, select: { id: true, public_code: true } });
    const map = new Map<bigint, bigint>();
    for (const [i, e] of entries.entries()) {
      const credential = printed[i], at = when(i);
      await prisma.access_credentials.update({ where: { id: credential.id }, data: { ticket_id: e.ticket, status: 'ACTIVO' } });
      await prisma.credential_assignments.create({ data: { credential_id: credential.id, ticket_id: e.ticket, user_id: e.user.id, assigned_by: supervisor.id, reason: 'Asignación inicial', assigned_at: at } });
      await audit(ev.id, supervisor.id, 'QR_ASIGNADO', 'ACCESS_CREDENTIAL', credential.id, at, { ticketId: e.ticket.toString(), publicCode: credential.public_code }, { assignmentId: supervisor.assignment });
      map.set(e.user.id, credential.id);
    }
    return map;
  }

  /** Vencimiento ya procesado: movimiento EXPIRACION por el saldo restante y billeteras EXPIRADAS. */
  async function expirePoints(ev: Ev, expiredAt: Date) {
    const doneAt = plus(expiredAt, 5 * MIN);
    await prisma.events.update({ where: { id: ev.id }, data: { points_expire_at: expiredAt, points_expiration_processed_at: doneAt } });
    for (const [k, walletId] of [...walletIds]) {
      const [user, event] = k.split(':');
      if (event !== ev.id.toString()) continue;
      const left = balance(BigInt(user), ev.id);
      if (left > 0) await ledger({ user: BigInt(user), event: ev.id, type: 'EXPIRACION', amount: -left, at: doneAt, reason: 'Vencimiento automático de puntos del evento' });
      await prisma.event_wallets.update({ where: { id: walletId }, data: { status: 'EXPIRADA', expired_at: doneAt, expiry_notice_sent_at: plus(expiredAt, -3 * DAY) } });
      if (left > 0) await audit(ev.id, admin.id, 'PUNTOS_VENCIDOS', 'EVENT_WALLET', walletId, doneAt, { userId: user, amount: left.toFixed(2), automated: true }, { reason: 'Vencimiento automático' });
    }
  }
  const salesTotal = async (ev: Ev) => Number((await prisma.$queryRaw<{ total: Prisma.Decimal | null }[]>`SELECT SUM(total) AS total FROM sales WHERE event_id = ${ev.id}`)[0].total ?? 0);

  /** Simula una jornada completa: puerta, recargas, ventas y salidas. Devuelve quiénes entraron. */
  async function runDay(ev: Ev, dayIndex: number, opts: { attendees: { user: User; credential: bigint }[]; from: Date; to: Date; supervisor: Operator; rechargers: { op: Operator; cash: bigint }[]; shops: { store: bigint; helper: Operator; menu: (() => [Product, number][]) }[]; exits: boolean; denied?: { user: User; credential: bigint; reason: string }[]; rechargeAmounts?: number[]; salesPerPerson?: [number, number] }) {
    if (opts.to <= opts.from) return [];
    const span = opts.to.getTime() - opts.from.getTime();
    const entries = spread(opts.from, plus(opts.from, span * 0.55), opts.attendees.length);
    const inside: { user: User; credential: bigint; in: Date }[] = [];
    for (const [i, a] of opts.attendees.entries()) { await door(ev, dayIndex, a.user, a.credential, opts.supervisor, 'ENTRY', entries[i]); inside.push({ ...a, in: entries[i] }); }
    for (const [i, d] of (opts.denied ?? []).entries()) await door(ev, dayIndex, d.user, d.credential, opts.supervisor, 'ENTRY', plus(opts.from, (25 + i * 37) * MIN > span ? span / 2 : (25 + i * 37) * MIN), d.reason);
    // Recargas: casi todos cargan al entrar; algunos vuelven a recargar más tarde.
    for (const [i, a] of inside.entries()) {
      if (rand() < 0.1) continue;
      const r = opts.rechargers[i % opts.rechargers.length];
      const when = plus(a.in, between(3, 25) * MIN);
      if (when >= opts.to) continue;
      await recharge(ev, a.user, pick(opts.rechargeAmounts ?? [50, 80, 100, 100, 150, 200]), r.op, r.cash, when, `cred-${a.credential}`);
      if (rand() < 0.25) { const later = plus(when, between(90, 240) * MIN); if (later < opts.to) await recharge(ev, a.user, pick([50, 50, 100]), opts.rechargers[(i + 1) % opts.rechargers.length].op, opts.rechargers[(i + 1) % opts.rechargers.length].cash, later, `cred-${a.credential}`); }
    }
    // Ventas repartidas en las tiendas del evento.
    const [minSales, maxSales] = opts.salesPerPerson ?? [2, 4];
    for (const a of inside) {
      const n = between(minSales, maxSales);
      const firstSale = plus(a.in, 30 * MIN);
      if (firstSale >= opts.to) continue; // entró hace poco: todavía no compró nada
      for (const when of spread(firstSale, opts.to, n)) {
        const shop = pick(opts.shops);
        await sale(ev, shop.store, shop.helper, a.user, shop.menu(), when, a.credential);
      }
    }
    if (opts.exits) for (const a of inside) { const out = plus(opts.to, -between(5, 80) * MIN); if (out > a.in) await door(ev, dayIndex, a.user, a.credential, opts.supervisor, 'EXIT', out); }
    return inside.map(a => a.user);
  }
  const drinkMenu = (storeMenu = drinksMenu) => () => [[pick(storeMenu), between(1, 3)]] as [Product, number][];
  const burgerPick = () => [[pick([P.clasica, P.clasica, P.doble, P.salchipapa, P.veggie]), 1], [P.papas, between(0, 2)]] as [Product, number][];
  const cafePick = () => [[pick(cafeMenu), between(1, 2)], ...(rand() < 0.4 ? [[P.saltena, between(1, 3)]] : [])] as [Product, number][];

  /* ==================================================================
     1) Neon Pulse Cochabamba 2026 · EN CURSO (ayer, hoy y mañana)
     ================================================================== */
  const neon = await makeEvent({
    name: 'Neon Pulse Cochabamba 2026', org: orgs.uma.id,
    description: 'Tres jornadas de música electrónica, arte digital y gastronomía urbana en el Complejo Ferial. Acceso con manilla física o QR en el teléfono y consumo 100 % sin efectivo con la billetera del evento.',
    location: 'Cochabamba', venue: 'Complejo Ferial Cochabamba', address: 'Av. Ramón Rivero s/n, zona Las Cuadras, Cochabamba', lat: -17.3895, lng: -66.1568, capacity: 1200,
    mode: 'PHYSICAL_WRISTBAND', cutoff: at(addDays(today, -4), 23, 59), colors: ['#e11d74', '#22d3ee'], asset: 'neon-pulse', createdAt: at(addDays(today, -42), 10),
    days: [{ ymd: addDays(today, -1), name: 'Día 1 · Apertura', from: [7, 0], to: [2, 0], overnight: true }, { ymd: today, name: 'Día 2 · Main Stage', from: [7, 0], to: [2, 0], overnight: true }, { ymd: addDays(today, 1), name: 'Día 3 · Gran cierre', from: [7, 0], to: [2, 0], overnight: true }],
    types: [
      { name: 'General Día 1', price: 90, quota: 250, days: [0], description: 'Acceso a la jornada de apertura.' },
      { name: 'General Día 2', price: 100, quota: 250, days: [1], description: 'Acceso a la jornada Main Stage.' },
      { name: 'General Día 3', price: 100, quota: 250, days: [2], description: 'Acceso a la jornada de cierre.' },
      { name: 'Full Pass 3 días', price: 240, quota: 350, days: [0, 1, 2], description: 'Las tres jornadas con una sola entrada.' },
      { name: 'VIP Full Pass', price: 420, quota: 100, days: [0, 1, 2], description: 'Tres jornadas, zona VIP y barra preferencial.' },
    ],
  });
  const nAccess = await assign(neon, people.access, 'SUPERVISOR', { scope: 'ACCESOS' });
  const nBands = await assign(neon, people.wristbands, 'SUPERVISOR', { scope: 'MANILLAS' });
  const nRene = await assign(neon, people.recharger, 'RECARGADOR');
  const nJuan = await assign(neon, people.juan, 'RECARGADOR', { dayIndexes: [0, 1] });
  const nRita = await assign(neon, people.refunds, 'REFUND_OPERATOR', { canPay: true });
  const nBiz = await joinBusinesses(neon, { burger: true, cafe: true, vip: true });

  // 58 asistentes con historia + Ana y Pablo con QR virtual (compraron después del límite de manillas).
  const neonPool = [carla, lucia, mateo, valentina, sebastian, camila, andres, daniela, gabriel, natalia, jorge, paula, ...shuffle(extras).slice(0, 46)];
  const neonTypeFor = (u: User, i: number) => u === carla || u === paula ? 'VIP Full Pass' : u === mateo || u === andres ? 'General Día 1' : u === sebastian || u === jorge ? 'General Día 2' : u === gabriel ? 'General Día 3' : [lucia, valentina, camila, daniela, natalia].includes(u) ? 'Full Pass 3 días' : (['Full Pass 3 días', 'Full Pass 3 días', 'Full Pass 3 días', 'General Día 1', 'General Día 2', 'General Día 2', 'General Día 3', 'VIP Full Pass'] as const)[i % 8];
  const neonTickets: { user: User; type: string; ticket: bigint; mode: 'PHYSICAL' | 'VIRTUAL' }[] = [];
  const salesWindow = spread(at(addDays(today, -38), 10), at(addDays(today, -5), 22), neonPool.length);
  // Algunas compras agrupadas: una persona compra para un amigo.
  for (let i = 0; i < neonPool.length; i++) {
    const user = neonPool[i];
    const type = neonTypeFor(user, i);
    const friend = i > 12 && i % 7 === 0 && i + 1 < neonPool.length ? neonPool[i + 1] : null;
    const items = [{ type, holder: user }, ...(friend ? [{ type: neonTypeFor(friend, i + 1), holder: friend }] : [])];
    const { tickets } = await order(neon, user, items, salesWindow[i], 'APROBADA', 'PHYSICAL');
    tickets.forEach((t, k) => neonTickets.push({ user: items[k].holder!, type: items[k].type, ticket: t.id, mode: 'PHYSICAL' }));
    if (friend) i++;
  }
  const late = at(addDays(today, -3), 12);
  for (const [user, type, h] of [[ana, 'Full Pass 3 días', 0], [pablo, 'General Día 2', 5], [fernanda, 'Full Pass 3 días', 20], [diegoV, 'General Día 3', 26]] as const) {
    const { tickets } = await order(neon, user, [{ type, holder: user }], plus(late, h * HOUR), 'APROBADA', 'VIRTUAL');
    await virtualPass(neon, [tickets[0].id]);
    neonTickets.push({ user, type, ticket: tickets[0].id, mode: 'VIRTUAL' });
  }
  // Movimientos de pagos que siguen en curso o fallaron.
  await order(neon, mateo, [{ type: 'General Día 3', holder: mateo }], past(plus(at(today, 7), -25 * MIN)), 'PENDIENTE_APROBACION', 'VIRTUAL', { receipt: 'receipt-100' });
  await order(neon, brenda, [{ type: 'General Día 2', holder: brenda }], at(addDays(today, -2), 18, 30), 'RECHAZADA', 'VIRTUAL', { receipt: 'receipt-generic-c', rejection: 'El comprobante es por Bs 90 y el total de la orden es Bs 100. Vuelve a reservar y paga el monto exacto.' });
  await order(neon, extras[40], [{ type: 'Full Pass 3 días', holder: extras[40] }], at(addDays(today, -2), 21), 'EXPIRADA', 'VIRTUAL');

  // Lote de QR físicos impresos: todas las entradas físicas + 10 de reserva.
  const physical = neonTickets.filter(t => t.mode === 'PHYSICAL');
  const batch = await credentials.createBatch({ user: { id: admin.id.toString(), globalRole: 'ADMIN' } }, neon.id, physical.length + 10, 10, 30);
  await prisma.qr_batches.update({ where: { id: BigInt(batch.id) }, data: { created_at: at(addDays(today, -4), 11) } });
  await audit(neon.id, admin.id, 'QR_LOTE_GENERADO', 'QR_BATCH', BigInt(batch.id), at(addDays(today, -4), 11), { quantity: physical.length + 10, sizeMm: 30 });
  const printed = await prisma.access_credentials.findMany({ where: { event_id: neon.id, type: 'PHYSICAL' }, orderBy: { id: 'asc' }, select: { id: true, public_code: true, token_ciphertext: true } });
  const decrypt = (value: string | null) => (credentials as any).decrypt(value) as string;
  let next = 0;
  const bandTime = plus(neon.days[0].start_at, -3 * HOUR);
  let luciaOld: bigint | null = null;
  // Llegan hoy sin manilla: sirven para mostrar «Asignar manillas» y luego la puerta.
  const withoutBand = new Set([gabriel.id, natalia.id, sebastian.id, jorge.id]);
  for (const [i, entry] of physical.entries()) {
    if (withoutBand.has(entry.user.id)) continue;
    // Quien solo tiene Día 2 o 3 recoge su manilla ese día por la mañana.
    const firstDay = Math.min(...neon.types[entry.type].days);
    const when = firstDay === 0 ? plus(bandTime, i * 2 * MIN) : firstDay === 1 ? minDate(plus(plus(neon.days[1].start_at, -150 * MIN), i * MIN), plus(now, -30 * MIN)) : null;
    if (!when || when > now) continue;
    const credential = printed[next++];
    await prisma.access_credentials.update({ where: { id: credential.id }, data: { ticket_id: entry.ticket, status: 'ACTIVO' } });
    await prisma.credential_assignments.create({ data: { credential_id: credential.id, ticket_id: entry.ticket, user_id: entry.user.id, assigned_by: people.wristbands.id, reason: 'Asignación inicial', assigned_at: when } });
    await audit(neon.id, people.wristbands.id, 'QR_ASIGNADO', 'ACCESS_CREDENTIAL', credential.id, when, { ticketId: entry.ticket.toString(), publicCode: credential.public_code }, { assignmentId: nBands.assignment });
    if (entry.user === lucia) {
      // Reposición: Lucía perdió su manilla; la anterior queda INVALIDADA y nunca vuelve a abrir la puerta.
      const replacement = printed[next++], later = plus(neon.days[0].start_at, 10 * HOUR + 40 * MIN);
      luciaOld = credential.id;
      await prisma.access_credentials.update({ where: { id: credential.id }, data: { status: 'INVALIDADO' } });
      await prisma.access_credentials.update({ where: { id: replacement.id }, data: { ticket_id: entry.ticket, status: 'ACTIVO' } });
      await prisma.credential_assignments.create({ data: { credential_id: replacement.id, ticket_id: entry.ticket, user_id: entry.user.id, assigned_by: people.wristbands.id, previous_credential_id: credential.id, reason: 'Manilla extraviada en la pista', assigned_at: later } });
      await audit(neon.id, people.wristbands.id, 'QR_INVALIDADO', 'ACCESS_CREDENTIAL', credential.id, later, { publicCode: credential.public_code, replacedBy: replacement.id.toString() }, { assignmentId: nBands.assignment, reason: 'Manilla extraviada en la pista' });
      await audit(neon.id, people.wristbands.id, 'QR_REASIGNADO', 'ACCESS_CREDENTIAL', replacement.id, later, { publicCode: replacement.public_code, previousCredentialId: credential.id.toString() }, { assignmentId: nBands.assignment, reason: 'Manilla extraviada en la pista' });
    }
  }
  const spareTokens = printed.slice(next).map(p => ({ code: p.public_code, token: decrypt(p.token_ciphertext) }));
  const cred = new Map<bigint, bigint>();
  for (const entry of neonTickets) { const found = await prisma.access_credentials.findFirst({ where: { ticket_id: entry.ticket, status: 'ACTIVO' }, select: { id: true } }); if (found) cred.set(entry.user.id, found.id); }
  const neonHas = (user: User, day: number) => neonTickets.some(t => t.user.id === user.id && neon.types[t.type].days.includes(day));
  const neonAttendees = (day: number) => neonTickets.filter(t => neon.types[t.type].days.includes(day) && cred.has(t.user.id)).map(t => ({ user: t.user, credential: cred.get(t.user.id)! }));

  // Stock inicial (cargado por cada negocio dos días antes).
  const prep = at(addDays(today, -3), 15);
  for (const [p, qty] of [[P.coca, 160], [P.agua, 180], [P.limonada, 60], [P.cerveza, 240], [P.energy, 80], [P.mojito, 50]] as const) await initStock(neon, central.id, p, qty, 20, people.drinksRep, prep);
  for (const [p, qty] of [[P.coca, 30], [P.agua, 40], [P.cerveza, 90], [P.mojito, 30]] as const) await initStock(neon, vip.id, p, qty, 12, people.drinksRep, prep);
  for (const [p, qty] of [[P.clasica, 110], [P.doble, 60], [P.papas, 40], [P.salchipapa, 40], [P.veggie, 25]] as const) await initStock(neon, truck.id, p, qty, 10, people.burgerRep, prep);
  for (const [p, qty] of [[P.americano, 120], [P.capuccino, 80], [P.chocolate, 60], [P.saltena, 150], [P.brownie, 40]] as const) await initStock(neon, cafeStand.id, p, qty, 15, people.cafeRep, prep);
  const neonShops = (vipOpen: boolean) => [
    { store: central.id, helper: nBiz.helena, menu: drinkMenu() }, { store: central.id, helper: nBiz.helena, menu: drinkMenu() },
    { store: truck.id, helper: nBiz.diego!, menu: burgerPick }, { store: cafeStand.id, helper: nBiz.kevin!, menu: cafePick },
    ...(vipOpen ? [{ store: vip.id, helper: nBiz.victor!, menu: drinkMenu([P.cerveza, P.mojito, P.agua, P.coca]) }] : []),
  ];

  // Día 1 (ayer): jornada completa; cajas cerradas (una con diferencia por revisar).
  const d1 = neon.days[0];
  const reneD1 = await openCash(neon, nRene, 'RECARGADOR', plus(d1.start_at, -50 * MIN), 300);
  const juanD1 = await openCash(neon, nJuan, 'RECARGADOR', plus(d1.start_at, -40 * MIN), 200);
  const ritaD1 = await openCash(neon, nRita, 'REFUND_OPERATOR', plus(d1.start_at, 10 * MIN), 1500);
  const wrongDay1 = neonTickets.filter(t => !neonHas(t.user, 0) && cred.has(t.user.id)).slice(0, 3).map(t => ({ user: t.user, credential: cred.get(t.user.id)!, reason: DIA_NO_AUTORIZADO }));
  const day1 = await runDay(neon, 0, { attendees: neonAttendees(0), from: plus(d1.start_at, 20 * MIN), to: plus(d1.end_at, -40 * MIN), supervisor: nAccess, rechargers: [{ op: nRene, cash: reneD1 }, { op: nRene, cash: reneD1 }, { op: nJuan, cash: juanD1 }], shops: neonShops(true), exits: true, denied: wrongDay1 });
  // René se equivocó al digitar: revirtió la recarga dentro de su caja y la registró bien.
  const typo = await recharge(neon, day1[3], 200, nRene, reneD1, plus(neon.days[0].start_at, 5 * HOUR + 12 * MIN), 'cred-error');
  await reverseRecharge(neon, day1[3], typo, 200, nRene, reneD1, plus(neon.days[0].start_at, 5 * HOUR + 14 * MIN), 'Monto mal digitado: era Bs 20');
  await recharge(neon, day1[3], 20, nRene, reneD1, plus(neon.days[0].start_at, 5 * HOUR + 15 * MIN), 'cred-corregida');
  // Carla salió a su auto y volvió a entrar (reingreso); un intento de doble ingreso fue rechazado.
  await door(neon, 0, carla, cred.get(carla.id)!, nAccess, 'ENTRY', plus(neon.days[0].start_at, 11 * HOUR + 5 * MIN), YA_DENTRO);
  if (luciaOld) await door(neon, 0, lucia, luciaOld, nAccess, 'ENTRY', plus(neon.days[0].start_at, 12 * HOUR + 15 * MIN), MANILLA_INVALIDADA);
  await moveStock(neon, central.id, P.cerveza, 'RESTOCK', 48, people.drinksRep.id, plus(neon.days[0].start_at, 7 * HOUR + 20 * MIN), 'Reposición desde el depósito: 2 cajas de 24');
  await moveStock(neon, central.id, P.coca, 'ADJUSTMENT', -2, people.drinksRep.id, plus(neon.days[0].start_at, 9 * HOUR + 5 * MIN), 'Merma: dos botellas rotas en la barra');
  const aguaNow = inventory.get(ikey(neon.id, central.id, P.agua.id))!.qty;
  await moveStock(neon, central.id, P.agua, 'CORRECTION', Math.max(0, aguaNow - 1), people.drinksRep.id, plus(neon.days[0].end_at, -15 * MIN), 'Conteo físico al cierre: faltó 1 botella');
  // Quienes solo tenían el Día 1 piden la devolución de su saldo al salir.
  for (const t of neonTickets.filter(t => t.type === 'General Día 1')) { const left = balance(t.user.id, neon.id); if (left > 0 && rand() < 0.75) await refund(neon, t.user, left, nRita, ritaD1, plus(d1.end_at, -between(15, 60) * MIN)); }
  await closeCash(neon, nRene, reneD1, plus(d1.end_at, 25 * MIN), 0, null, { decision: 'CLOSED', notes: 'Cuadra con el arqueo.', at: past(at(today, 8, 30)) });
  await closeCash(neon, nJuan, juanD1, plus(d1.end_at, 30 * MIN), -20, 'Faltaron Bs 20: entregué cambio de más a un cliente en la fila.');
  await closeCash(neon, nRita, ritaD1, plus(d1.end_at, 40 * MIN), 0, null, { decision: 'CLOSED', notes: null, at: past(at(today, 8, 45)) });

  // Día 2 (hoy): solo lo ocurrido hasta ahora; las cajas siguen ABIERTAS.
  const d2 = neon.days[1];
  const nowCut = new Date(nowMs - 5 * MIN);
  const todayEnd = minDate(nowCut, plus(d2.end_at, -30 * MIN));
  const reneD2 = await openCash(neon, nRene, 'RECARGADOR', plus(d2.start_at, -45 * MIN), 300);
  const juanD2 = await openCash(neon, nJuan, 'RECARGADOR', plus(d2.start_at, -35 * MIN), 200);
  if (todayEnd > plus(d2.start_at, 15 * MIN)) {
    const wrongDay2 = neonTickets.filter(t => !neonHas(t.user, 1) && cred.has(t.user.id)).slice(0, 2).map(t => ({ user: t.user, credential: cred.get(t.user.id)!, reason: DIA_NO_AUTORIZADO }));
    await runDay(neon, 1, { attendees: neonAttendees(1).filter((_, i) => i % 9 !== 4), from: plus(d2.start_at, 10 * MIN), to: todayEnd, supervisor: nAccess, rechargers: [{ op: nRene, cash: reneD2 }, { op: nJuan, cash: juanD2 }], shops: neonShops(true), exits: false, denied: wrongDay2, salesPerPerson: [1, 3] });
    // Algunas personas ya salieron (fuera), el resto sigue DENTRO.
    for (const t of neonAttendees(1).filter((_, i) => i % 6 === 1)) { const p = presence.get(`${d2.id}:${t.user.id}`); if (p?.status === 'DENTRO') { const out = new Date(Math.min(+todayEnd, +plus(p.at, between(60, 180) * MIN))); if (out > p.at) await door(neon, 1, t.user, t.credential, nAccess, 'EXIT', out); } }
  }
  const ritaD2 = await openCash(neon, nRita, 'REFUND_OPERATOR', plus(d2.start_at, 5 * MIN), 1000);
  for (const t of neonTickets.filter(t => t.type === 'General Día 1').slice(0, 3)) { const left = balance(t.user.id, neon.id); if (left > 0) await refund(neon, t.user, left, nRita, ritaD2, minDate(plus(d2.start_at, (60 + Number(t.ticket % 50n)) * MIN), nowCut)); }
  // Papas agotadas (estado AGOTADO) y Barra VIP con stock bajo.
  const papas = inventory.get(ikey(neon.id, truck.id, P.papas.id))!;
  if (papas.qty > 0) await moveStock(neon, truck.id, P.papas, 'ADJUSTMENT', -papas.qty, people.burgerRep.id, minDate(nowCut, plus(neon.days[1].start_at, 9 * HOUR)), 'Merma: aceite en mal estado, se descartó la última tanda');
  const vipCoca = inventory.get(ikey(neon.id, vip.id, P.coca.id))!;
  if (vipCoca.qty > 8) await moveStock(neon, vip.id, P.coca, 'CORRECTION', 6, people.drinksRep.id, minDate(nowCut, plus(neon.days[1].start_at, 10 * HOUR)), 'Conteo físico: se trasladaron botellas a la Barra Central');

  /* ==================================================================
     2) Andes Sound Festival La Paz 2026 · FINALIZADO hace 5 días
     ================================================================== */
  const andes = await makeEvent({
    name: 'Andes Sound Festival La Paz 2026', org: orgs.altiplano.id,
    description: 'Dos noches de rock y fusión andina con la ciudad de fondo. Evento finalizado: se conservan reportes, cajas, devoluciones y liquidaciones.',
    location: 'La Paz', venue: 'Explanada del Mirador Andino', address: 'Av. del Ejército s/n, Miraflores, La Paz', lat: -16.4990, lng: -68.1193, capacity: 900,
    mode: 'VIRTUAL_QR', colors: ['#6366f1', '#f97316'], asset: 'andes-sound', createdAt: at(addDays(today, -55), 10),
    days: [{ ymd: addDays(today, -6), name: 'Noche 1 · Fusión', from: [18, 0], to: [2, 0], overnight: true }, { ymd: addDays(today, -5), name: 'Noche 2 · Rock', from: [18, 0], to: [2, 0], overnight: true }],
    types: [{ name: 'Noche 1', price: 80, quota: 300, days: [0], description: 'Primera noche.' }, { name: 'Noche 2', price: 80, quota: 300, days: [1], description: 'Segunda noche.' }, { name: 'Pase 2 noches', price: 140, quota: 300, days: [0, 1], description: 'Las dos noches.' }],
  });
  await assign(andes, people.organizer, 'ORGANIZER');
  const aAccess = await assign(andes, people.access, 'SUPERVISOR', { scope: 'ACCESOS' });
  const aRene = await assign(andes, people.recharger, 'RECARGADOR');
  const aJuan = await assign(andes, people.juan, 'RECARGADOR');
  // Mesa de devoluciones posterior al evento: horario personalizado hasta 3 días después de hoy.
  const aRita = await assign(andes, people.refunds, 'REFUND_OPERATOR', { canPay: true, from: plus(andes.start, 0), until: at(addDays(today, 3), 20) });
  const aBiz = await joinBusinesses(andes, { burger: true, cafe: true });
  const andesPeople = [ana, carla, lucia, mateo, daniela, jorge, sebastian, camila, paula, andres, ...shuffle(extras).slice(0, 34)];
  const andesCred = new Map<bigint, { type: string; credential: bigint }>();
  const andesSales = spread(at(addDays(today, -40), 9), at(addDays(today, -7), 20), andesPeople.length);
  for (const [i, user] of andesPeople.entries()) {
    const type = i % 5 === 3 ? 'Noche 1' : i % 5 === 4 ? 'Noche 2' : 'Pase 2 noches';
    const { tickets } = await order(andes, user, [{ type, holder: user }], andesSales[i], 'APROBADA', 'VIRTUAL');
    await virtualPass(andes, [tickets[0].id]);
    andesCred.set(user.id, { type, credential: (await credentialOf(tickets[0].id)).id });
  }
  for (const [p, qty] of [[P.coca, 150], [P.agua, 150], [P.cerveza, 260], [P.limonada, 50], [P.energy, 60]] as const) await initStock(andes, central.id, p, qty, 15, people.drinksRep, at(addDays(today, -8), 15));
  for (const [p, qty] of [[P.clasica, 90], [P.doble, 50], [P.papas, 70], [P.veggie, 20]] as const) await initStock(andes, truck.id, p, qty, 8, people.burgerRep, at(addDays(today, -8), 15));
  for (const [p, qty] of [[P.americano, 90], [P.chocolate, 90], [P.saltena, 100], [P.capuccino, 60]] as const) await initStock(andes, cafeStand.id, p, qty, 10, people.cafeRep, at(addDays(today, -8), 15));
  const reneAndes = await openCash(andes, aRene, 'RECARGADOR', plus(andes.days[0].start_at, -45 * MIN), 300);
  const juanAndes = await openCash(andes, aJuan, 'RECARGADOR', plus(andes.days[0].start_at, -40 * MIN), 200);
  for (const [dayIndex, day] of andes.days.entries()) {
    const attendees = andesPeople.filter(u => andes.types[andesCred.get(u.id)!.type].days.includes(dayIndex)).map(u => ({ user: u, credential: andesCred.get(u.id)!.credential }));
    await runDay(andes, dayIndex, { attendees, from: plus(day.start_at, 10 * MIN), to: plus(day.end_at, -20 * MIN), supervisor: aAccess, rechargers: [{ op: aRene, cash: reneAndes }, { op: aJuan, cash: juanAndes }], shops: [{ store: central.id, helper: aBiz.helena, menu: drinkMenu([P.coca, P.agua, P.cerveza, P.cerveza, P.limonada, P.energy]) }, { store: truck.id, helper: aBiz.diego!, menu: burgerPick }, { store: cafeStand.id, helper: aBiz.kevin!, menu: cafePick }], exits: true, rechargeAmounts: [60, 80, 100, 120, 150] });
  }
  const ritaAndes = await openCash(andes, aRita, 'REFUND_OPERATOR', plus(andes.days[1].end_at, -2 * HOUR), 1500);
  for (const user of shuffle(andesPeople).slice(0, 9)) { const left = balance(user.id, andes.id); if (left > 0) await refund(andes, user, left, aRita, ritaAndes, plus(andes.end, -between(10, 100) * MIN)); }
  await closeCash(andes, aRene, reneAndes, plus(andes.end, 30 * MIN), 0, null, { decision: 'CLOSED', notes: 'Arqueo conforme.', at: plus(andes.end, 10 * HOUR) });
  await closeCash(andes, aJuan, juanAndes, plus(andes.end, 35 * MIN), 10, 'Sobraron Bs 10: un cliente no esperó su cambio.', { decision: 'REVIEWED', notes: 'Registrar el sobrante como ingreso extraordinario. Recordar dar el cambio exacto.', at: plus(andes.end, 11 * HOUR) });
  await closeCash(andes, aRita, ritaAndes, plus(andes.end, 45 * MIN), 0, null, { decision: 'CLOSED', notes: null, at: plus(andes.end, 10 * HOUR) });
  // Ajuste administrativo con caso de soporte: cobro duplicado reconocido.
  const jorgeCase = await supportTicket(jorge, andes.id, 'PURCHASE', 'Me cobraron dos veces una hamburguesa', 'En el Food Truck Norte me descontaron dos veces la misma hamburguesa clásica la segunda noche, cerca de las 23:10.', plus(andes.end, 4 * HOUR), { status: 'RESOLVED', note: 'Se verificó el cobro duplicado y se acreditaron 45 pts en tu billetera del Andes Sound.', at: plus(andes.end, 20 * HOUR) });
  const adjustment = await ledger({ user: jorge.id, event: andes.id, type: 'AJUSTE', amount: 45, operator: admin.id, at: plus(andes.end, 20 * HOUR), reason: 'Compensación por cobro duplicado reconocido en Food Truck Norte', support: jorgeCase.id });
  await audit(andes.id, admin.id, 'WALLET_ADJUSTMENT', 'WALLET_TRANSACTION', adjustment, plus(andes.end, 20 * HOUR), { userId: jorge.id.toString(), amount: '45.00', supportCode: jorgeCase.code }, { reason: 'Compensación por cobro duplicado reconocido en Food Truck Norte' });
  // Liquidaciones: Urban Drinks PAGADA, Café Andino APROBADA (por entregar) y Urban Burger PENDIENTE de aprobación.
  const paidAt = plus(andes.end, 30 * HOUR);
  const drinksGross = Number((await prisma.$queryRaw<{ total: Prisma.Decimal | null }[]>`SELECT SUM(s.total) AS total FROM sales s JOIN stores st ON st.id = s.store_id WHERE s.event_id = ${andes.id} AND st.business_id = ${drinks.id}`)[0].total ?? 0);
  const ritaPayout = await openCash(andes, aRita, 'REFUND_OPERATOR', plus(paidAt, -30 * MIN), Math.ceil(drinksGross / 100) * 100 + 500);
  await settlement(andes, drinks, people.drinksRep, plus(andes.end, 9 * HOUR), { approvedAt: plus(andes.end, 26 * HOUR), paid: { at: paidAt, by: aRita, cash: ritaPayout } });
  const lateLeft = balance(daniela.id, andes.id);
  if (lateLeft > 0) await refund(andes, daniela, lateLeft, aRita, ritaPayout, plus(paidAt, 20 * MIN));
  await closeCash(andes, aRita, ritaPayout, plus(paidAt, HOUR), 0, null, { decision: 'CLOSED', notes: 'Pago de liquidación y una devolución post-evento.', at: plus(paidAt, 20 * HOUR) });
  await settlement(andes, cafe, people.cafeRep, plus(andes.end, 28 * HOUR), { approvedAt: at(addDays(today, -1), 10, 20), adjust: { amount: -18, reason: 'Descuento por 1 capuccino reclamado y devuelto al cliente', at: at(addDays(today, -1), 10, 5) } });
  await settlement(andes, burger, people.burgerRep, at(addDays(today, -1), 11, 15));
  await supportTicket(people.burgerRep, andes.id, 'SETTLEMENT', 'Consulta sobre la liquidación del Andes Sound', 'Solicitamos la liquidación de Urban Burger. ¿Cuándo podemos pasar a recoger el efectivo y quién debe ir?', at(addDays(today, -1), 11, 30));

  /* ==================================================================
     3) Rock en el Valle Tarija 2026 · FINALIZADO hace 3 semanas
     ================================================================== */
  const rock = await makeEvent({
    name: 'Rock en el Valle Tarija 2026', org: orgs.uma.id,
    description: 'Una tarde-noche de rock nacional entre viñedos. Evento cerrado: cajas aprobadas y negocios liquidados.',
    location: 'Tarija', venue: 'Parque Temático Los Molinos', address: 'Carretera a San Lorenzo km 4, Tarija', lat: -21.4930, lng: -64.7340, capacity: 600,
    mode: 'VIRTUAL_QR', colors: ['#dc2626', '#fde047'], asset: 'rock-valle', createdAt: at(addDays(today, -70), 10),
    days: [{ ymd: addDays(today, -22), name: 'Jornada única', from: [16, 0], to: [2, 0], overnight: true }],
    types: [{ name: 'General', price: 70, quota: 500, days: [0], description: 'Acceso general.' }, { name: 'Preferencial', price: 120, quota: 100, days: [0], description: 'Zona frente al escenario.' }],
  });
  const rAccess = await assign(rock, people.access, 'SUPERVISOR', { scope: 'ACCESOS' });
  const rRene = await assign(rock, people.recharger, 'RECARGADOR');
  const rRita = await assign(rock, people.refunds, 'REFUND_OPERATOR', { canPay: true });
  const rBiz = await joinBusinesses(rock, { burger: true });
  const rockPeople = [valentina, sebastian, gabriel, natalia, fernanda, diegoV, ...shuffle(extras).slice(0, 30)];
  const rockAttendees = [];
  for (const [i, user] of rockPeople.entries()) {
    const { tickets } = await order(rock, user, [{ type: i % 4 === 0 ? 'Preferencial' : 'General', holder: user }], plus(at(addDays(today, -60), 12), i * 30 * HOUR), 'APROBADA', 'VIRTUAL');
    await virtualPass(rock, [tickets[0].id]);
    rockAttendees.push({ user, credential: (await credentialOf(tickets[0].id)).id });
  }
  for (const [p, qty] of [[P.coca, 100], [P.agua, 120], [P.cerveza, 220]] as const) await initStock(rock, central.id, p, qty, 15, people.drinksRep, at(addDays(today, -24), 15));
  for (const [p, qty] of [[P.clasica, 70], [P.doble, 40], [P.papas, 60]] as const) await initStock(rock, truck.id, p, qty, 8, people.burgerRep, at(addDays(today, -24), 15));
  const reneRock = await openCash(rock, rRene, 'RECARGADOR', plus(rock.start, -50 * MIN), 300);
  await runDay(rock, 0, { attendees: rockAttendees, from: plus(rock.start, 15 * MIN), to: plus(rock.end, -30 * MIN), supervisor: rAccess, rechargers: [{ op: rRene, cash: reneRock }], shops: [{ store: central.id, helper: rBiz.helena, menu: drinkMenu([P.coca, P.agua, P.cerveza, P.cerveza]) }, { store: truck.id, helper: rBiz.diego!, menu: burgerPick }], exits: true });
  const ritaRock = await openCash(rock, rRita, 'REFUND_OPERATOR', plus(rock.end, -90 * MIN), 1000);
  for (const user of rockPeople.slice(0, 12)) { const left = balance(user.id, rock.id); if (left > 0) await refund(rock, user, left, rRita, ritaRock, plus(rock.end, -between(10, 80) * MIN)); }
  await closeCash(rock, rRene, reneRock, plus(rock.end, 20 * MIN), 0, null, { decision: 'CLOSED', notes: 'Arqueo conforme.', at: plus(rock.end, 12 * HOUR) });
  await closeCash(rock, rRita, ritaRock, plus(rock.end, 30 * MIN), 0, null, { decision: 'CLOSED', notes: null, at: plus(rock.end, 12 * HOUR) });
  const rockPayAt = plus(rock.end, 3 * DAY);
  const ritaRockPay = await openCash(rock, rRita, 'REFUND_OPERATOR', plus(rockPayAt, -20 * MIN), 4000);
  await settlement(rock, drinks, people.drinksRep, plus(rock.end, 20 * HOUR), { approvedAt: plus(rock.end, 2 * DAY), paid: { at: rockPayAt, by: rRita, cash: ritaRockPay } });
  await settlement(rock, burger, people.burgerRep, plus(rock.end, 22 * HOUR), { approvedAt: plus(rock.end, 2 * DAY), paid: { at: plus(rockPayAt, 40 * MIN), by: rRita, cash: ritaRockPay } });
  await closeCash(rock, rRita, ritaRockPay, plus(rockPayAt, 2 * HOUR), 0, null, { decision: 'CLOSED', notes: 'Entrega de dos liquidaciones con firma de recepción.', at: plus(rockPayAt, 20 * HOUR) });

  /* ==================================================================
     4) Noche de Gala QPass 2026 · finalizado hace 45 días, puntos VENCIDOS
     ================================================================== */
  const gala = await makeEvent({
    name: 'Noche de Gala QPass 2026', org: orgs.uma.id,
    description: 'Gala anual de QPass con cena show y orquesta en vivo. Sus puntos vencieron 30 días después del evento.',
    location: 'Santa Cruz de la Sierra', venue: 'Salón Imperial', address: 'Av. San Martín, Equipetrol, Santa Cruz', lat: -17.7650, lng: -63.1960, capacity: 300,
    mode: 'VIRTUAL_QR', colors: ['#a78bfa', '#facc15'], asset: 'gala-uma', createdAt: at(addDays(today, -95), 10),
    days: [{ ymd: addDays(today, -45), name: 'Noche de gala', from: [20, 0], to: [2, 0], overnight: true }],
    types: [{ name: 'Cena show', price: 350, quota: 260, days: [0], description: 'Cena de tres tiempos, show y barra.' }, { name: 'Mesa VIP (por persona)', price: 500, quota: 40, days: [0], description: 'Mesa preferencial junto al escenario.' }],
  });
  const gAccess = await assign(gala, people.access, 'SUPERVISOR', { scope: 'ACCESOS' });
  const gRene = await assign(gala, people.recharger, 'RECARGADOR');
  const gBiz = await joinBusinesses(gala, {});
  for (const [p, qty] of [[P.agua, 80], [P.cerveza, 120], [P.limonada, 40], [P.mojito, 40]] as const) await initStock(gala, central.id, p, qty, 10, people.drinksRep, plus(gala.start, -DAY));
  const reneGala = await openCash(gala, gRene, 'RECARGADOR', plus(gala.start, -HOUR), 300);
  const galaPeople = [ana, carla, jorge, lucia, ...shuffle(extras).slice(0, 12)];
  const galaAttendees = [];
  for (const [i, user] of galaPeople.entries()) {
    const { tickets } = await order(gala, user, [{ type: i % 4 === 0 ? 'Mesa VIP (por persona)' : 'Cena show', holder: user }], at(addDays(today, -75 + i), 18), 'APROBADA', 'VIRTUAL');
    await virtualPass(gala, [tickets[0].id]);
    galaAttendees.push({ user, credential: (await credentialOf(tickets[0].id)).id });
  }
  await runDay(gala, 0, { attendees: galaAttendees, from: plus(gala.start, 10 * MIN), to: plus(gala.end, -30 * MIN), supervisor: gAccess, rechargers: [{ op: gRene, cash: reneGala }], shops: [{ store: central.id, helper: gBiz.helena, menu: drinkMenu([P.agua, P.cerveza, P.limonada, P.mojito]) }], exits: true, rechargeAmounts: [100, 120, 150, 200], salesPerPerson: [1, 3] });
  await closeCash(gala, gRene, reneGala, plus(gala.end, 20 * MIN), 0, null, { decision: 'CLOSED', notes: null, at: plus(gala.end, 12 * HOUR) });
  await settlement(gala, drinks, people.drinksRep, plus(gala.end, DAY), { approvedAt: plus(gala.end, 2 * DAY), paid: { at: plus(gala.end, 3 * DAY), by: { id: admin.id, assignment: null }, cash: null } });
  await expirePoints(gala, plus(gala.end, 30 * DAY));

  /* ==================================================================
     5) Oktober Fest Santa Cruz 2026 · A LA VENTA (en 9 días) · se compra con manilla física
     ================================================================== */
  const oktober = await makeEvent({
    name: 'Oktober Fest Santa Cruz 2026', org: orgs.uma.id,
    description: 'La fiesta cervecera más grande del oriente: bandas en vivo, comida típica, concursos y cerveza artesanal. Tu entrada es una manilla física: la recoges en el ingreso mostrando tu CI.',
    location: 'Santa Cruz de la Sierra', venue: 'Centro de Convenciones del Oriente', address: 'Av. Cristo Redentor, 4to anillo, Santa Cruz', lat: -17.7570, lng: -63.1810, capacity: 1500,
    mode: 'PHYSICAL_WRISTBAND', cutoff: at(addDays(today, 7), 23, 59), colors: ['#f59e0b', '#16a34a'], asset: 'oktober', createdAt: at(addDays(today, -26), 10),
    days: [{ ymd: addDays(today, 9), name: 'Jornada única', from: [16, 0], to: [2, 0], overnight: true }],
    types: [{ name: 'General', price: 80, quota: 1200, days: [0], description: 'Acceso general.' }, { name: 'VIP', price: 180, quota: 200, days: [0], description: 'Zona VIP con mesas y barra exclusiva.' }, { name: 'Preventa 2x1', price: 120, quota: 100, days: [0], description: 'Agotada: dos entradas generales por precio especial.', saleEnd: at(addDays(today, -10), 23, 59), inactive: true }],
  });
  await assign(oktober, people.recharger, 'RECARGADOR');
  await assign(oktober, people.access, 'SUPERVISOR', { scope: 'ACCESOS' });
  await assign(oktober, people.refunds, 'REFUND_OPERATOR');
  await joinBusinesses(oktober, { burger: true });
  for (const [p, qty] of [[P.cerveza, 600], [P.agua, 250], [P.coca, 200], [P.limonada, 80]] as const) await initStock(oktober, central.id, p, qty, 40, people.drinksRep, at(addDays(today, -1), 16));
  for (const [p, qty] of [[P.clasica, 150], [P.doble, 80], [P.papas, 120], [P.salchipapa, 80]] as const) await initStock(oktober, truck.id, p, qty, 20, people.burgerRep, at(addDays(today, -1), 17));
  const okPeople = shuffle(extras).slice(0, 26);
  const okSales = spread(at(addDays(today, -24), 9), past(at(today, 6)), okPeople.length);
  for (const [i, user] of okPeople.entries()) {
    const type = i % 5 === 0 ? 'VIP' : 'General';
    await order(oktober, user, [{ type, holder: user }], okSales[i], 'APROBADA', 'PHYSICAL');
  }
  const friend = await order(oktober, ana, [{ type: 'General', holder: ana }, { type: 'General', email: 'marcelo.rios@gmail.demo', name: 'Marcelo Ríos' }], at(addDays(today, -4), 21), 'APROBADA', 'PHYSICAL');
  // Entrada para un tercero sin cuenta: invitación pendiente de reclamo (el token real solo viaja por correo).
  await prisma.invitations.create({ data: { ticket_id: friend.tickets[1].id, kind: 'TICKET', email: 'marcelo.rios@gmail.demo', token: randomBytes(32).toString('hex'), status: 'PENDIENTE', first_name: 'Marcelo', last_name: 'Ríos', event_id: oktober.id, invited_by: ana.id, expires_at: plus(at(addDays(today, -4), 23), 30 * DAY), created_at: at(addDays(today, -4), 23) } });
  await order(oktober, lucia, [{ type: 'VIP', holder: lucia }], at(addDays(today, -3), 10), 'APROBADA', 'PHYSICAL');
  await order(oktober, camila, [{ type: 'General', holder: camila }, { type: 'General', holder: andres }], at(addDays(today, -1), 20), 'PENDIENTE_APROBACION', 'PHYSICAL', { receipt: 'receipt-160' });
  await order(oktober, jorge, [{ type: 'VIP', holder: jorge }], past(at(today, 7, 40)), 'PENDIENTE_APROBACION', 'PHYSICAL', { receipt: 'receipt-180' });
  await order(oktober, paula, [{ type: 'General', holder: paula }], at(addDays(today, -1), 22, 15), 'PENDIENTE_APROBACION', 'PHYSICAL', { receipt: 'receipt-80' });
  await prisma.invitations.create({ data: { kind: 'STAFF', email: 'marco.soliz@demo.qpass.dev', token: randomBytes(32).toString('hex'), status: 'PENDIENTE', first_name: 'Marco', last_name: 'Soliz', role: 'SUPERVISOR', scope: 'ACCESOS', event_id: oktober.id, invited_by: admin.id, expires_at: plus(now, 6 * DAY), created_at: new Date(nowMs - DAY) } });
  await prisma.invitations.create({ data: { kind: 'HELPER', email: 'laura.antezana@demo.qpass.dev', token: randomBytes(32).toString('hex'), status: 'PENDIENTE', first_name: 'Laura', last_name: 'Antezana', role: 'HELPER', event_id: oktober.id, business_id: drinks.id, store_id: central.id, invited_by: people.drinksRep.id, expires_at: plus(now, 5 * DAY), created_at: new Date(nowMs - 2 * DAY) } });
  await audit(oktober.id, admin.id, 'INVITACION_PERSONAL', 'INVITATION', null, new Date(nowMs - DAY), { email: 'marco.soliz@demo.qpass.dev', role: 'SUPERVISOR', scope: 'ACCESOS' });
  await audit(oktober.id, people.drinksRep.id, 'INVITACION_AYUDANTE', 'INVITATION', null, new Date(nowMs - 2 * DAY), { email: 'laura.antezana@demo.qpass.dev', store: 'Barra Central' });

  /* ==================================================================
     6) Countdown 2027 · A LA VENTA (31 de diciembre) · QR en el teléfono
     ================================================================== */
  const year = Number(today.slice(0, 4));
  const nye = `${year}-12-31` > today ? `${year}-12-31` : `${year + 1}-12-31`;
  const countdown = await makeEvent({
    name: `Countdown ${Number(nye.slice(0, 4)) + 1} Cochabamba`, org: orgs.altiplano.id,
    description: 'Recibe el año nuevo con DJs en vivo, show de luces y brindis a medianoche en el Campo Ferial de Alalay. Puntos de la billetera válidos solo en esta noche.',
    location: 'Cochabamba', venue: 'Campo Ferial de Alalay', address: 'Av. Petrolera km 2, Cochabamba', lat: -17.4135, lng: -66.1365, capacity: 2000,
    mode: 'VIRTUAL_QR', colors: ['#c084fc', '#facc15'], asset: 'countdown', createdAt: at(addDays(today, -15), 10),
    days: [{ ymd: nye, name: 'Noche de Año Nuevo', from: [21, 0], to: [5, 0], overnight: true }],
    types: [{ name: 'General', price: 150, quota: 1500, days: [0], description: 'Acceso general a la fiesta.' }, { name: 'Preferencial', price: 220, quota: 400, days: [0], description: 'Zona frente al escenario y barra rápida.' }, { name: 'VIP', price: 380, quota: 100, days: [0], description: 'Lounge VIP con brindis incluido.' }],
  });
  await assign(countdown, people.organizer, 'ORGANIZER');
  await assign(countdown, people.access, 'SUPERVISOR', { scope: 'ACCESOS' });
  await assign(countdown, people.recharger, 'RECARGADOR');
  await joinBusinesses(countdown, { cafe: true });
  const cdPeople = shuffle(extras).slice(0, 18);
  const cdSales = spread(at(addDays(today, -13), 9), past(at(today, 6)), cdPeople.length);
  for (const [i, user] of cdPeople.entries()) {
    const { tickets } = await order(countdown, user, [{ type: i % 6 === 0 ? 'VIP' : i % 3 === 0 ? 'Preferencial' : 'General', holder: user }], cdSales[i], 'APROBADA', 'VIRTUAL');
    await virtualPass(countdown, [tickets[0].id]);
  }
  await order(countdown, diegoV, [{ type: 'General', holder: diegoV }, { type: 'General', holder: gabriel }], at(addDays(today, -1), 19, 10), 'PENDIENTE_APROBACION', 'VIRTUAL', { receipt: 'receipt-300' });
  await order(countdown, fernanda, [{ type: 'Preferencial', holder: fernanda }], past(at(today, 8, 5)), 'PENDIENTE_APROBACION', 'VIRTUAL', { receipt: 'receipt-220' });
  await order(countdown, pablo, [{ type: 'General', holder: pablo }], new Date(nowMs - 6 * MIN), 'ESPERANDO_PAGO', 'VIRTUAL', { expiresAt: plus(now, 24 * MIN) });

  /* ==================================================================
     7) Electro Carnaval Oruro 2027 · PROGRAMADO (preventa)
     ================================================================== */
  const carnival = await makeEvent({
    name: 'Electro Carnaval Oruro 2027', org: orgs.altiplano.id,
    description: 'Dos noches de música electrónica en la previa del carnaval. Preventa limitada de Full Pass.',
    location: 'Oruro', venue: 'Coliseo Cerrado de Oruro', address: 'Av. 6 de Agosto y calle Ayacucho, Oruro', lat: -17.9690, lng: -67.1150, capacity: 1800,
    mode: 'VIRTUAL_QR', colors: ['#f472b6', '#34d399'], asset: 'electro-carnaval', createdAt: at(addDays(today, -6), 10),
    days: [{ ymd: addDays(today, 70), name: 'Noche 1', from: [21, 0], to: [4, 0], overnight: true }, { ymd: addDays(today, 71), name: 'Noche 2', from: [21, 0], to: [4, 0], overnight: true }],
    types: [{ name: 'Preventa Full Pass', price: 160, quota: 300, days: [0, 1], description: 'Las dos noches a precio de preventa.', saleEnd: at(addDays(today, 20), 23, 59) }, { name: 'Full Pass', price: 220, quota: 1200, days: [0, 1], description: 'Las dos noches.' }, { name: 'Noche individual', price: 130, quota: 300, days: [0], description: 'Solo la primera noche.' }],
  });
  for (const [i, user] of shuffle(extras).slice(0, 8).entries()) {
    const { tickets } = await order(carnival, user, [{ type: 'Preventa Full Pass', holder: user }], at(addDays(today, -5 + Math.floor(i / 2)), 10 + i), 'APROBADA', 'VIRTUAL');
    await virtualPass(carnival, [tickets[0].id]);
  }

  /* ==================================================================
     8) Jazz Festival Sucre 2026 · CANCELADO
     ================================================================== */
  const jazz = await makeEvent({
    name: 'Jazz Festival Sucre 2026', org: orgs.sucre.id,
    description: 'Festival de jazz al aire libre en el centro histórico. Cancelado por la organización; las entradas vendidas conservan su historial.',
    location: 'Sucre', venue: 'Patio del Centro Cultural', address: 'Calle Calvo 150, centro histórico, Sucre', lat: -19.0476, lng: -65.2596, capacity: 250,
    mode: 'VIRTUAL_QR', colors: ['#0ea5e9', '#f43f5e'], asset: 'jazz-sucre', createdAt: at(addDays(today, -30), 10),
    cancelled: { at: at(addDays(today, -8), 11), reason: 'El elenco principal suspendió su gira por Sudamérica. Se coordinará el reembolso de entradas por fuera del sistema.' },
    days: [{ ymd: addDays(today, 20), name: 'Función única', from: [19, 0], to: [23, 0] }],
    types: [{ name: 'Platea', price: 120, quota: 250, days: [0], description: 'Ubicación numerada.' }],
  });
  for (const [i, user] of [ana, valentina, ...shuffle(extras).slice(0, 3)].entries()) await order(jazz, user, [{ type: 'Platea', holder: user }], at(addDays(today, -26 + i * 3), 12), 'APROBADA', 'VIRTUAL');

  /* ==================================================================
     9) Bienvenida Univalle 2026 · FINALIZADO hace 12 semanas (QR en el teléfono)
     ================================================================== */
  const welcome = await makeEvent({
    name: 'Bienvenida Univalle 2026', org: orgs.uma.id,
    description: 'La fiesta de bienvenida al semestre: DJs, bandas universitarias y patio de comidas en el campus. Entradas con QR en el teléfono y consumo sin efectivo.',
    location: 'Cochabamba', venue: 'Campus Univalle Tiquipaya', address: 'Calle Guillermina Martínez s/n, Tiquipaya, Cochabamba', lat: -17.3445, lng: -66.2135, capacity: 800,
    mode: 'VIRTUAL_QR', colors: ['#2563eb', '#f43f5e'], banner: 'confetti.jpg', createdAt: at(addDays(today, -112), 10),
    days: [{ ymd: addDays(today, -84), name: 'Noche de bienvenida', from: [19, 0], to: [1, 0], overnight: true }],
    types: [{ name: 'General', price: 40, quota: 650, days: [0], description: 'Acceso general.' }, { name: 'VIP', price: 80, quota: 150, days: [0], description: 'Zona VIP con barra preferencial.' }],
  });
  const wAccess = await assign(welcome, people.access, 'SUPERVISOR', { scope: 'ACCESOS' });
  const wRene = await assign(welcome, people.recharger, 'RECARGADOR');
  const wRita = await assign(welcome, people.refunds, 'REFUND_OPERATOR', { canPay: true });
  const wBiz = await joinBusinesses(welcome, { burger: true });
  const welcomePeople = [ana, lucia, mateo, valentina, sebastian, camila, gabriel, natalia, fernanda, diegoV, ...shuffle(extras).slice(0, 34)];
  const welcomeSales = spread(at(addDays(today, -104), 9), at(addDays(today, -85), 21), welcomePeople.length);
  const welcomeAttendees = [];
  for (const [i, user] of welcomePeople.entries()) {
    const { tickets } = await order(welcome, user, [{ type: i % 5 === 0 ? 'VIP' : 'General', holder: user }], welcomeSales[i], 'APROBADA', 'VIRTUAL');
    await virtualPass(welcome, [tickets[0].id]);
    welcomeAttendees.push({ user, credential: (await credentialOf(tickets[0].id)).id });
  }
  await order(welcome, brenda, [{ type: 'VIP', holder: brenda }], at(addDays(today, -88), 20), 'RECHAZADA', 'VIRTUAL', { receipt: 'receipt-generic-a', rejection: 'El comprobante no es legible. Sube una captura completa donde se vea el monto y la fecha.' });
  await order(welcome, extras[3], [{ type: 'General', holder: extras[3] }], at(addDays(today, -86), 23), 'EXPIRADA', 'VIRTUAL');
  for (const [p, qty] of [[P.coca, 120], [P.agua, 140], [P.cerveza, 200], [P.energy, 70]] as const) await initStock(welcome, central.id, p, qty, 15, people.drinksRep, at(addDays(today, -85), 16));
  for (const [p, qty] of [[P.clasica, 80], [P.papas, 70], [P.salchipapa, 60]] as const) await initStock(welcome, truck.id, p, qty, 8, people.burgerRep, at(addDays(today, -85), 16));
  const reneWelcome = await openCash(welcome, wRene, 'RECARGADOR', plus(welcome.start, -45 * MIN), 300);
  await runDay(welcome, 0, { attendees: welcomeAttendees, from: plus(welcome.start, 15 * MIN), to: plus(welcome.end, -25 * MIN), supervisor: wAccess, rechargers: [{ op: wRene, cash: reneWelcome }], shops: [{ store: central.id, helper: wBiz.helena, menu: drinkMenu([P.coca, P.agua, P.cerveza, P.cerveza, P.energy]) }, { store: truck.id, helper: wBiz.diego!, menu: burgerPick }], exits: true, rechargeAmounts: [30, 50, 50, 80, 100] });
  const ritaWelcome = await openCash(welcome, wRita, 'REFUND_OPERATOR', plus(welcome.end, -90 * MIN), 800);
  for (const user of shuffle(welcomePeople).slice(0, 10)) { const left = balance(user.id, welcome.id); if (left > 0) await refund(welcome, user, left, wRita, ritaWelcome, plus(welcome.end, -between(3, 20) * MIN)); }
  await closeCash(welcome, wRene, reneWelcome, plus(welcome.end, 20 * MIN), 0, null, { decision: 'CLOSED', notes: 'Arqueo conforme.', at: plus(welcome.end, 12 * HOUR) });
  await closeCash(welcome, wRita, ritaWelcome, plus(welcome.end, 30 * MIN), 0, null, { decision: 'CLOSED', notes: null, at: plus(welcome.end, 12 * HOUR) });
  const welcomePay = plus(welcome.end, 2 * DAY);
  const ritaWelcomePay = await openCash(welcome, wRita, 'REFUND_OPERATOR', plus(welcomePay, -20 * MIN), Math.ceil(await salesTotal(welcome) / 100) * 100 + 500);
  await settlement(welcome, drinks, people.drinksRep, plus(welcome.end, 14 * HOUR), { approvedAt: plus(welcome.end, DAY + 3 * HOUR), paid: { at: welcomePay, by: wRita, cash: ritaWelcomePay } });
  await settlement(welcome, burger, people.burgerRep, plus(welcome.end, 15 * HOUR), { approvedAt: plus(welcome.end, DAY + 3 * HOUR), paid: { at: plus(welcomePay, 30 * MIN), by: wRita, cash: ritaWelcomePay } });
  await closeCash(welcome, wRita, ritaWelcomePay, plus(welcomePay, 90 * MIN), 0, null, { decision: 'CLOSED', notes: 'Entrega de dos liquidaciones con firma de recepción.', at: plus(welcomePay, 18 * HOUR) });
  await expirePoints(welcome, plus(welcome.end, 30 * DAY));

  /* ==================================================================
     10) Feria Sabores de Bolivia 2026 · FINALIZADO hace 2 meses · dos días con manillas físicas
     ================================================================== */
  const feria = await makeEvent({
    name: 'Feria Sabores de Bolivia 2026', org: orgs.uma.id,
    description: 'Un fin de semana con la comida de los nueve departamentos, música en vivo y café de altura. Acceso con manilla física y consumo sin efectivo con la billetera del evento.',
    location: 'Cochabamba', venue: 'Parque de la Familia', address: 'Av. Costanera y Av. Libertador Bolívar, Cochabamba', lat: -17.3787, lng: -66.1546, capacity: 1500,
    mode: 'PHYSICAL_WRISTBAND', cutoff: at(addDays(today, -66), 23, 59), colors: ['#f97316', '#16a34a'], banner: 'bar.jpg', createdAt: at(addDays(today, -96), 10),
    days: [{ ymd: addDays(today, -63), name: 'Sábado', from: [11, 0], to: [21, 0] }, { ymd: addDays(today, -62), name: 'Domingo', from: [11, 0], to: [21, 0] }],
    types: [
      { name: 'Sábado', price: 30, quota: 600, days: [0], description: 'Acceso el sábado.' },
      { name: 'Domingo', price: 30, quota: 600, days: [1], description: 'Acceso el domingo.' },
      { name: 'Pase fin de semana', price: 50, quota: 400, days: [0, 1], description: 'Los dos días con la misma manilla.' },
    ],
  });
  const fAccess = await assign(feria, people.access, 'SUPERVISOR', { scope: 'ACCESOS' });
  const fBands = await assign(feria, people.wristbands, 'SUPERVISOR', { scope: 'MANILLAS' });
  const fRene = await assign(feria, people.recharger, 'RECARGADOR');
  const fJuan = await assign(feria, people.juan, 'RECARGADOR');
  const fRita = await assign(feria, people.refunds, 'REFUND_OPERATOR', { canPay: true });
  const fBiz = await joinBusinesses(feria, { burger: true, cafe: true });
  const feriaPeople = [ana, carla, mateo, lucia, camila, andres, daniela, paula, jorge, natalia, ...shuffle(extras).slice(0, 36)];
  const feriaSales = spread(at(addDays(today, -90), 9), at(addDays(today, -67), 21), feriaPeople.length);
  const feriaTickets: { user: User; type: string; ticket: bigint }[] = [];
  for (const [i, user] of feriaPeople.entries()) {
    const type = i % 4 === 1 ? 'Sábado' : i % 4 === 2 ? 'Domingo' : 'Pase fin de semana';
    const { tickets } = await order(feria, user, [{ type, holder: user }], feriaSales[i], 'APROBADA', 'PHYSICAL');
    feriaTickets.push({ user, type, ticket: tickets[0].id });
  }
  await order(feria, extras[7], [{ type: 'Pase fin de semana', holder: extras[7] }], at(addDays(today, -70), 19), 'RECHAZADA', 'PHYSICAL', { receipt: 'receipt-generic-b', rejection: 'El comprobante no corresponde a la cuenta del evento.' });
  // Cada quien recoge su manilla en el ingreso del primer día de su entrada.
  const feriaBand = await issueWristbands(feria, feriaTickets, fBands, i => plus(feria.days[Math.min(...feria.types[feriaTickets[i].type].days)].start_at, (-45 + i) * MIN));
  for (const [p, qty] of [[P.coca, 150], [P.agua, 220], [P.limonada, 120], [P.cerveza, 160]] as const) await initStock(feria, central.id, p, qty, 20, people.drinksRep, at(addDays(today, -64), 15));
  for (const [p, qty] of [[P.clasica, 120], [P.doble, 60], [P.papas, 120], [P.salchipapa, 90], [P.veggie, 40]] as const) await initStock(feria, truck.id, p, qty, 10, people.burgerRep, at(addDays(today, -64), 15));
  for (const [p, qty] of [[P.americano, 140], [P.capuccino, 120], [P.chocolate, 90], [P.saltena, 240], [P.brownie, 80]] as const) await initStock(feria, cafeStand.id, p, qty, 15, people.cafeRep, at(addDays(today, -64), 15));
  for (const [dayIndex, day] of feria.days.entries()) {
    const rc = await openCash(feria, fRene, 'RECARGADOR', plus(day.start_at, -45 * MIN), 300);
    const jc = await openCash(feria, fJuan, 'RECARGADOR', plus(day.start_at, -40 * MIN), 200);
    const attendees = feriaTickets.filter(t => feria.types[t.type].days.includes(dayIndex)).map(t => ({ user: t.user, credential: feriaBand.get(t.user.id)! }));
    await runDay(feria, dayIndex, { attendees, from: plus(day.start_at, 10 * MIN), to: plus(day.end_at, -20 * MIN), supervisor: fAccess, rechargers: [{ op: fRene, cash: rc }, { op: fJuan, cash: jc }], shops: [{ store: central.id, helper: fBiz.helena, menu: drinkMenu([P.coca, P.agua, P.limonada, P.limonada, P.cerveza]) }, { store: truck.id, helper: fBiz.diego!, menu: burgerPick }, { store: cafeStand.id, helper: fBiz.kevin!, menu: cafePick }, { store: cafeStand.id, helper: fBiz.kevin!, menu: cafePick }], exits: true, rechargeAmounts: [30, 50, 50, 80, 100], salesPerPerson: [2, 5] });
    await closeCash(feria, fRene, rc, plus(day.end_at, 20 * MIN), 0, null, { decision: 'CLOSED', notes: 'Arqueo conforme.', at: plus(day.end_at, 14 * HOUR) });
    if (dayIndex === 0) await closeCash(feria, fJuan, jc, plus(day.end_at, 25 * MIN), -10, 'Faltaron Bs 10: un billete roto que el banco no aceptó.', { decision: 'REVIEWED', notes: 'Diferencia justificada; se registra como pérdida menor.', at: plus(day.end_at, 14 * HOUR) });
    else await closeCash(feria, fJuan, jc, plus(day.end_at, 25 * MIN), 0, null, { decision: 'CLOSED', notes: null, at: plus(day.end_at, 14 * HOUR) });
  }
  await moveStock(feria, cafeStand.id, P.saltena, 'RESTOCK', 60, people.cafeRep.id, plus(feria.days[1].start_at, 3 * HOUR), 'Segunda horneada del día');
  const ritaFeria = await openCash(feria, fRita, 'REFUND_OPERATOR', plus(feria.end, -3 * HOUR), 1500);
  for (const t of shuffle(feriaTickets).slice(0, 16)) { const left = balance(t.user.id, feria.id); if (left > 0) await refund(feria, t.user, left, fRita, ritaFeria, plus(feria.end, -between(2, 15) * MIN)); }
  await closeCash(feria, fRita, ritaFeria, plus(feria.end, 30 * MIN), 0, null, { decision: 'CLOSED', notes: null, at: plus(feria.end, 15 * HOUR) });
  const feriaPay = plus(feria.end, 3 * DAY);
  const ritaFeriaPay = await openCash(feria, fRita, 'REFUND_OPERATOR', plus(feriaPay, -20 * MIN), Math.ceil(await salesTotal(feria) / 100) * 100 + 500);
  await settlement(feria, drinks, people.drinksRep, plus(feria.end, 16 * HOUR), { approvedAt: plus(feria.end, 2 * DAY), paid: { at: feriaPay, by: fRita, cash: ritaFeriaPay } });
  await settlement(feria, burger, people.burgerRep, plus(feria.end, 18 * HOUR), { approvedAt: plus(feria.end, 2 * DAY), paid: { at: plus(feriaPay, 25 * MIN), by: fRita, cash: ritaFeriaPay } });
  await settlement(feria, cafe, people.cafeRep, plus(feria.end, 20 * HOUR), { approvedAt: plus(feria.end, 2 * DAY + 2 * HOUR), adjust: { amount: -28, reason: 'Devolución de dos capuccinos servidos fríos', at: plus(feria.end, 2 * DAY + HOUR) }, paid: { at: plus(feriaPay, 50 * MIN), by: fRita, cash: ritaFeriaPay } });
  await closeCash(feria, fRita, ritaFeriaPay, plus(feriaPay, 2 * HOUR), 0, null, { decision: 'CLOSED', notes: 'Entrega de tres liquidaciones con firma de recepción.', at: plus(feriaPay, 20 * HOUR) });
  await expirePoints(feria, plus(feria.end, 30 * DAY));

  /* ==================================================================
     11) Noche de Stand-up La Paz · FINALIZADO hace 33 días (teatro)
     ================================================================== */
  const comedy = await makeEvent({
    name: 'Noche de Stand-up La Paz', org: orgs.altiplano.id,
    description: 'Cuatro comediantes bolivianos en una noche de humor en vivo. Barra abierta antes del show y en el intermedio.',
    location: 'La Paz', venue: 'Teatro Municipal Alberto Saavedra Pérez', address: 'Calle Genaro Sanjinés esq. Indaburo, La Paz', lat: -16.4958, lng: -68.1334, capacity: 350,
    mode: 'VIRTUAL_QR', colors: ['#eab308', '#a855f7'], banner: 'lights.jpg', createdAt: at(addDays(today, -58), 10),
    days: [{ ymd: addDays(today, -33), name: 'Función única', from: [20, 0], to: [23, 30] }],
    types: [{ name: 'Platea', price: 70, quota: 280, days: [0], description: 'Ubicación en platea.' }, { name: 'Palco', price: 120, quota: 70, days: [0], description: 'Palco con mejor vista.' }],
  });
  const cAccess = await assign(comedy, people.access, 'SUPERVISOR', { scope: 'ACCESOS' });
  const cRene = await assign(comedy, people.recharger, 'RECARGADOR');
  const cBiz = await joinBusinesses(comedy, {});
  const comedyPeople = [ana, jorge, paula, carla, ...shuffle(extras).slice(0, 22)];
  const comedyAttendees = [];
  for (const [i, user] of comedyPeople.entries()) {
    const { tickets } = await order(comedy, user, [{ type: i % 4 === 0 ? 'Palco' : 'Platea', holder: user }], at(addDays(today, -55 + Math.floor(i / 2)), 10 + (i % 10)), 'APROBADA', 'VIRTUAL');
    await virtualPass(comedy, [tickets[0].id]);
    comedyAttendees.push({ user, credential: (await credentialOf(tickets[0].id)).id });
  }
  for (const [p, qty] of [[P.agua, 60], [P.coca, 60], [P.cerveza, 90], [P.mojito, 40]] as const) await initStock(comedy, central.id, p, qty, 8, people.drinksRep, plus(comedy.start, -5 * HOUR));
  const reneComedy = await openCash(comedy, cRene, 'RECARGADOR', plus(comedy.start, -60 * MIN), 200);
  await runDay(comedy, 0, { attendees: comedyAttendees, from: plus(comedy.start, -40 * MIN), to: plus(comedy.end, -10 * MIN), supervisor: cAccess, rechargers: [{ op: cRene, cash: reneComedy }], shops: [{ store: central.id, helper: cBiz.helena, menu: drinkMenu([P.agua, P.coca, P.cerveza, P.mojito]) }], exits: true, rechargeAmounts: [40, 50, 60, 80], salesPerPerson: [1, 2] });
  await closeCash(comedy, cRene, reneComedy, plus(comedy.end, 15 * MIN), 0, null, { decision: 'CLOSED', notes: 'Arqueo conforme.', at: plus(comedy.end, 12 * HOUR) });
  await settlement(comedy, drinks, people.drinksRep, plus(comedy.end, 12 * HOUR), { approvedAt: plus(comedy.end, DAY), paid: { at: plus(comedy.end, 2 * DAY), by: { id: admin.id, assignment: null }, cash: null } });
  await expirePoints(comedy, plus(comedy.end, 30 * DAY));
  await supportTicket(paula, comedy.id, 'WALLET', '¿Qué pasa con mis puntos del stand-up?', 'Me sobraron 35 pts del show. ¿Puedo usarlos en otro evento?', plus(comedy.end, 2 * DAY), { status: 'CLOSED', note: 'Los puntos solo valen en el evento donde se cargaron. Podías pedir la devolución hasta la fecha de vencimiento que muestra tu billetera.', at: plus(comedy.end, 2 * DAY + 3 * HOUR) });

  /* ---------- Soporte ---------- */
  await supportTicket(ana, neon.id, 'WALLET', 'No veo mi recarga de anoche', 'Recargué Bs 100 en la barra de recargas y en mi billetera no aparecía. ¿Se registró?', at(addDays(today, -1), 21, 5), { status: 'RESOLVED', note: 'La recarga se registró correctamente; el saldo se actualiza al volver a abrir la billetera. ¡Gracias por avisar!', at: at(addDays(today, -1), 21, 40) });
  await supportTicket(carla, neon.id, 'PHOTO', 'Quiero actualizar mi foto de perfil', 'Mi foto es antigua y en la puerta tardaron en reconocerme. ¿Puedo cambiarla aunque el evento ya empezó?', past(at(today, 9, 10)));
  await supportTicket(lucia, andes.id, 'WALLET', 'Saldo restante del Andes Sound', 'Me quedaron puntos del Andes Sound. ¿Hasta cuándo puedo pedir la devolución en efectivo?', plus(andes.end, 30 * HOUR), { status: 'IN_REVIEW', note: 'Puedes acercarte a la mesa de devoluciones: tu saldo vence 30 días después del evento.', at: plus(andes.end, 40 * HOUR) });
  await supportTicket(pablo, oktober.id, 'TICKET', 'No recibí el correo de mi entrada', 'Compré una entrada y no me llegó ningún correo de confirmación.', at(addDays(today, -6), 10), { status: 'CLOSED', note: 'Las entradas aprobadas aparecen siempre en «Mis entradas»; el correo puede llegar a la carpeta de spam.', at: at(addDays(today, -6), 15) });
  await supportTicket(brenda, neon.id, 'PAYMENT', 'Me rechazaron el pago', 'Pagué Bs 90 por la entrada del Día 2 pero me rechazaron. ¿Qué hago?', at(addDays(today, -2), 20), { status: 'RESOLVED', note: 'El total era Bs 100. Te devolvimos los Bs 90 por transferencia; vuelve a reservar y paga el monto exacto.', at: at(addDays(today, -1), 10) });
  await supportTicket(mateo, neon.id, 'ACCESS', 'No pude entrar el Día 2', 'Mi entrada era solo del Día 1 y quise entrar hoy. Ya compré la del Día 3, ¿me la aprueban a tiempo?', past(at(today, 8, 20)));
  await supportTicket(valentina, jazz.id, 'TICKET', 'Reembolso del Jazz Festival', 'El festival se canceló. ¿Cómo recupero lo que pagué por la platea?', at(addDays(today, -7), 16), { status: 'IN_REVIEW', note: 'La organización coordina los reembolsos por transferencia esta semana. Te escribiremos al correo registrado.', at: at(addDays(today, -6), 9) });
  await supportTicket(people.helena, neon.id, 'OTHER', 'Lector de QR lento en Barra Central', 'El celular de la barra tarda en leer algunas manillas cuando hay poca luz.', at(addDays(today, -1), 19, 30), { status: 'RESOLVED', note: 'Se entregó una lámpara de apoyo para la barra. Recomendamos limpiar la cámara del teléfono.', at: at(addDays(today, -1), 20, 0) });

  /* ---------- Presencia por jornada ---------- */
  for (const row of presence.values()) {
    await prisma.event_day_attendance.create({ data: { event_day_id: row.day, user_id: row.user, event_id: row.event, presence_status: row.status, updated_at: row.at } });
    await prisma.$executeRaw`INSERT INTO event_attendee_state (event_id, user_id, presence_status, updated_at) VALUES (${row.event}, ${row.user}, ${row.status}, ${row.at}) ON CONFLICT (event_id, user_id) DO UPDATE SET presence_status = EXCLUDED.presence_status, updated_at = EXCLUDED.updated_at WHERE event_attendee_state.updated_at < EXCLUDED.updated_at`;
  }

  /* ---------- QR físicos sin asignar (solo para la demo local) ---------- */
  const dir = resolve(OUTPUT_DIR);
  mkdirSync(dir, { recursive: true });
  writeFileSync(resolve(dir, 'demo-qr-fisicos.txt'), [
    'QR físicos disponibles de Neon Pulse Cochabamba 2026 (para demostrar la asignación de manillas).',
    'Pega uno en «Asignar manillas» → Sebastián Torrez, Jorge Salazar o Natalia Arce (hoy pueden entrar). Archivo local: no se sube a Git.', '',
    ...spareTokens.map(t => `${t.code}\t${t.token}`), '',
  ].join('\n'), { mode: 0o600 });
  return { today, spare: spareTokens.length, users: crowd.length + 16 };
}

async function main() {
  const password = guard();
  const started = Date.now();
  console.log('Vaciando la base de datos…');
  await wipe();
  console.log('Creando el escenario de demostración (puede tardar un minuto)…');
  const result = await create(password);
  const counts = await prisma.$queryRaw<Record<string, number>[]>`SELECT (SELECT COUNT(*) FROM events)::int AS eventos, (SELECT COUNT(*) FROM users)::int AS personas, (SELECT COUNT(*) FROM tickets)::int AS entradas, (SELECT COUNT(*) FROM access_logs)::int AS accesos, (SELECT COUNT(*) FROM wallet_transactions)::int AS movimientos, (SELECT COUNT(*) FROM sales)::int AS ventas, (SELECT COUNT(*) FROM cash_sessions)::int AS cajas, (SELECT COUNT(*) FROM audit_logs)::int AS auditoria`;
  console.log([
    `Escenario demo creado en ${Math.round((Date.now() - started) / 1000)} s (hoy en Bolivia: ${result.today}).`,
    `  ${Object.entries(counts[0]).map(([k, v]) => `${v} ${k}`).join(' · ')}`,
    `  ${result.spare} QR físicos libres en ${OUTPUT_DIR.replace('/app/', '')}/demo-qr-fisicos.txt`,
    '  Cuentas y guion: docs/DEMO-PRESENTACION.md',
  ].join('\n'));
}

main().catch(error => { console.error(error); process.exitCode = 1; }).finally(() => prisma.$disconnect());
