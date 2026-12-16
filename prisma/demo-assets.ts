import 'dotenv/config';
import { v2 as cloudinary } from 'cloudinary';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';

/**
 * Sube a Cloudinary las imágenes del escenario de demostración y guarda `prisma/demo-assets.json`.
 *
 *  - Banners y retratos: fotografías reales de Unsplash (licencia Unsplash: uso libre, sin atribución obligatoria).
 *  - Asistentes adicionales: retratos de randomuser.me (pensados para datos de prueba).
 *  - Logos, QR de cobro y comprobantes: PNG generados para la demo (`prisma/demo-assets/`), con banco ficticio.
 *
 * Es idempotente: cada imagen tiene un public_id fijo dentro de `gestion-ingresos/demo/` y no se vuelve a subir si ya
 * figura en el manifiesto. Uso: `npm run demo:assets` (requiere las credenciales de Cloudinary en .env).
 */
export type DemoAsset = { publicId: string; url: string; width: number; height: number; bytes: number; mime: string; type: 'upload' | 'authenticated' };
export const MANIFEST = resolve(__dirname, 'demo-assets.json');
const FOLDER = 'gestion-ingresos/demo';

const unsplash = (id: string, kind: 'banner' | 'portrait') => kind === 'banner'
  ? `https://images.unsplash.com/photo-${id}?w=1920&h=1080&fit=crop&q=80&fm=jpg`
  : `https://images.unsplash.com/photo-${id}?w=640&h=640&fit=crop&crop=faces&q=82&fm=jpg`;

/** Banners de eventos (clave → id de Unsplash). */
export const BANNERS: Record<string, string> = {
  'neon-pulse': '1514525253161-7a46d19cd819',
  'andes-sound': '1540039155733-5bb30b53aa14',
  'rock-valle': '1429962714451-bb934ecdc4ec',
  'gala-uma': '1511795409834-ef04bbd61622',
  'oktober': '1535958636474-b021ee887b13',
  'countdown': '1533174072545-7a4b6ad7a6c3',
  'jazz-sucre': '1511192336575-5a79af67a629',
  'electro-carnaval': '1492684223066-81342ee5ff30',
};

/** Retratos de Unsplash (clave de persona → id). Personal, asistentes principales y público. */
export const PORTRAITS: Record<string, string> = {
  // Personal y cuentas de demostración
  'mariana': '1573496359142-b8d87734a5a2', 'olivia': '1508214751196-bcfd4ca60f91', 'samuel': '1557862921-37829c790f19',
  'sofia': '1580489944761-15a19d654956', 'rene': '1547425260-76bcadfb4f2c', 'juan': '1531427186611-ecfd6d936c79',
  'rita': '1567532939604-b6b5b0db2604', 'bruno': '1559548331-f9cb98001426', 'valeria': '1607746882042-944635dfe10e',
  'helena': '1520813792240-56fc4a3765a7', 'diego': '1603415526960-f7e0328c63b1', 'andrea': '1619895862022-09114b41f16f',
  'kevin': '1564564321837-a57b7070ac4f', 'ana': '1494790108377-be9c29b29330', 'pablo': '1539571696357-5a69c17a67c6',
  // Mujeres
  'w01': '1438761681033-6461ffad8d80', 'w02': '1544005313-94ddf0286df2', 'w03': '1534528741775-53994a69daeb', 'w04': '1524504388940-b1c1722653e1',
  'w05': '1488426862026-3ee34a7d66df', 'w06': '1529626455594-4ff0802cfb7e', 'w07': '1554151228-14d9def656e4', 'w08': '1548142813-c348350df52b',
  'w09': '1546961329-78bef0414d7c', 'w10': '1517841905240-472988babdf9', 'w11': '1489424731084-a5d8b219a5bb', 'w12': '1525134479668-1bee5c7c6845',
  'w13': '1526510747491-58f928ec870f', 'w14': '1550525811-e5869dd03032', 'w15': '1561406636-b80293969660', 'w16': '1569913486515-b74bf7751574',
  'w17': '1573140247632-f8fd74997d5c', 'w18': '1592621385612-4d7129426394',
  // Hombres
  'm01': '1500648767791-00dcc994a43e', 'm02': '1506794778202-cad84cf45f1d', 'm03': '1472099645785-5658abf4ff4e', 'm04': '1552058544-f2b08422138a',
  'm05': '1599566150163-29194dcaad36', 'm06': '1570295999919-56ceb5ecca61', 'm07': '1527980965255-d3b416303d12', 'm08': '1544723795-3fb6469f5b39',
  'm09': '1541647376583-8934aaf3448a', 'm10': '1590086782957-93c06ef21604', 'm11': '1507003211169-0a1dd7228f2d', 'm12': '1463453091185-61582044d556',
  'm13': '1492562080023-ab3db95bfbce', 'm14': '1513956589380-bad6acb9b9d4', 'm15': '1521119989659-a83eee488004', 'm16': '1528892952291-009c663ce843',
  'm17': '1530268729831-4b0b9e170218', 'm18': '1535713875002-d1d0cf377fde', 'm19': '1537368910025-700350fe46c7', 'm20': '1545167622-3a6ac756afa4',
  'm21': '1553267751-1c148a7280a1', 'm22': '1563237023-b1e970526dcb', 'm23': '1566492031773-4f4e44671857', 'm24': '1568602471122-7832951cc4c5',
  'm25': '1595152772835-219674b2a8a6', 'm26': '1601455763557-db1bea8a9a5a', 'm27': '1614289371518-722f2615943d', 'm28': '1618077360395-f3068be8e001',
  'm29': '1621592484082-2d05b1290d7a', 'm30': '1633332755192-727a05c4013d', 'm31': '1639149888905-fb39731f2e6c', 'm32': '1607990281513-2c110a25bd8c',
  'm33': '1504257432389-52343af06ae3',
};
/** Retratos adicionales para el público (randomuser.me). */
export const EXTRA_WOMEN = [1, 2, 3, 5, 6, 8, 9, 10, 11, 12, 14, 15, 17, 19, 20, 21, 22, 24, 25, 26, 28, 29, 31, 33, 34, 36, 38, 40, 41, 43];
export const EXTRA_MEN = [2, 4, 5, 7, 9, 10, 12, 14, 15, 17, 18, 20, 22, 24, 26];

/** PNG generados para la demo (nombre de archivo en prisma/demo-assets sin extensión). */
export const GENERATED = ['logo-neon-pulse', 'logo-andes-sound', 'logo-rock-valle', 'logo-gala-uma', 'logo-oktober', 'logo-countdown', 'logo-jazz-sucre', 'logo-electro-carnaval', 'bank-qr-uma'];
export const RECEIPTS = ['receipt-100', 'receipt-160', 'receipt-180', 'receipt-80', 'receipt-300', 'receipt-220', 'receipt-generic-a', 'receipt-generic-b', 'receipt-generic-c'];

export function loadManifest(): Record<string, DemoAsset> {
  return existsSync(MANIFEST) ? JSON.parse(readFileSync(MANIFEST, 'utf8')) : {};
}

async function main() {
  for (const key of ['CLOUDINARY_CLOUD_NAME', 'CLOUDINARY_API_KEY', 'CLOUDINARY_API_SECRET']) if (!process.env[key]) throw new Error(`Falta ${key} en .env`);
  cloudinary.config({ cloud_name: process.env.CLOUDINARY_CLOUD_NAME, api_key: process.env.CLOUDINARY_API_KEY, api_secret: process.env.CLOUDINARY_API_SECRET, secure: true });
  const manifest = loadManifest();
  const jobs: { key: string; source: string; publicId: string; type: 'upload' | 'authenticated' }[] = [];
  for (const [key, id] of Object.entries(BANNERS)) jobs.push({ key: `banner:${key}`, source: unsplash(id, 'banner'), publicId: `${FOLDER}/events/banner-${key}`, type: 'upload' });
  for (const [key, id] of Object.entries(PORTRAITS)) jobs.push({ key: `face:${key}`, source: unsplash(id, 'portrait'), publicId: `${FOLDER}/profiles/${key}`, type: 'upload' });
  EXTRA_WOMEN.forEach((n, i) => jobs.push({ key: `face:xw${String(i + 1).padStart(2, '0')}`, source: `https://randomuser.me/api/portraits/women/${n}.jpg`, publicId: `${FOLDER}/profiles/xw${String(i + 1).padStart(2, '0')}`, type: 'upload' }));
  EXTRA_MEN.forEach((n, i) => jobs.push({ key: `face:xm${String(i + 1).padStart(2, '0')}`, source: `https://randomuser.me/api/portraits/men/${n}.jpg`, publicId: `${FOLDER}/profiles/xm${String(i + 1).padStart(2, '0')}`, type: 'upload' }));
  for (const name of GENERATED) jobs.push({ key: `file:${name}`, source: resolve(__dirname, 'demo-assets', `${name}.png`), publicId: `${FOLDER}/${name.startsWith('logo') ? 'events' : 'bank'}/${name}`, type: 'upload' });
  for (const name of RECEIPTS) jobs.push({ key: `receipt:${name}`, source: resolve(__dirname, 'demo-assets', `${name}.png`), publicId: `${FOLDER}/receipts/${name}`, type: 'authenticated' });

  const pending = jobs.filter(job => !manifest[job.key]);
  console.log(`Imágenes demo: ${jobs.length} en total, ${pending.length} por subir.`);
  let done = 0;
  const worker = async () => {
    for (let job = pending.shift(); job; job = pending.shift()) {
      try {
        const r = await cloudinary.uploader.upload(job.source, { public_id: job.publicId, resource_type: 'image', type: job.type, overwrite: true, invalidate: true });
        manifest[job.key] = { publicId: r.public_id, url: r.secure_url, width: r.width, height: r.height, bytes: r.bytes, mime: r.format === 'png' ? 'image/png' : r.format === 'webp' ? 'image/webp' : 'image/jpeg', type: job.type };
        if (++done % 10 === 0) { console.log(`  ${done} subidas…`); writeFileSync(MANIFEST, JSON.stringify(manifest, null, 2)); }
      } catch (error) {
        console.error(`  ✗ ${job.key}: ${(error as { message?: string })?.message ?? error}`);
      }
    }
  };
  await Promise.all(Array.from({ length: 6 }, worker));
  writeFileSync(MANIFEST, JSON.stringify(manifest, null, 2));
  const missing = jobs.filter(job => !manifest[job.key]).map(job => job.key);
  if (missing.length) { console.error(`Faltan ${missing.length}: ${missing.join(', ')}`); process.exitCode = 1; }
  else console.log(`Listo: ${jobs.length} imágenes en Cloudinary (${FOLDER}). Manifiesto: prisma/demo-assets.json`);
}

if (require.main === module) main().catch(error => { console.error(error); process.exitCode = 1; });
