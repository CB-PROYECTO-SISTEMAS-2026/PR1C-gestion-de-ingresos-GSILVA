// Limpieza de Cloudinary: borra los archivos que NO usa la base actual (media_assets). Sin --apply solo muestra qué borraría.
// Uso: npm run media:clean   ·   npm run media:clean -- --apply   (guarda la lista de borrados en backups-local/)
require('dotenv').config({ path: __dirname + '/../.env', quiet: true });
const { Client } = require('pg');
const fs = require('fs');
const cloudinary = require(require.resolve('cloudinary', { paths: [__dirname + '/../apps/api'] })).v2;
cloudinary.config({ cloud_name: process.env.CLOUDINARY_CLOUD_NAME, api_key: process.env.CLOUDINARY_API_KEY, api_secret: process.env.CLOUDINARY_API_SECRET, secure: true });
(async () => {
  const db = new Client({ connectionString: process.env.DATABASE_URL }); await db.connect();
  const used = new Set((await db.query('select public_id from media_assets')).rows.map(r => r.public_id));
  await db.end();
  const all = [];
  for (const [resource_type, type] of [['image', 'upload'], ['image', 'authenticated'], ['image', 'private'], ['video', 'upload'], ['raw', 'upload']]) {
    let cursor;
    do {
      const r = await cloudinary.api.resources({ resource_type, type, max_results: 500, next_cursor: cursor }).catch(() => ({ resources: [] }));
      all.push(...r.resources.map(x => ({ resource_type, type, id: x.public_id, bytes: x.bytes })));
      cursor = r.next_cursor;
    } while (cursor);
  }
  const remove = all.filter(a => !used.has(a.id));
  const keep = all.length - remove.length;
  const byFolder = {};
  for (const a of remove) { const k = `${a.resource_type}/${a.type} ${a.id.includes('/') ? a.id.split('/').slice(0, -1).join('/') : '(raíz)'}`; byFolder[k] = (byFolder[k] || 0) + 1; }
  console.log(`Total ${all.length} · en uso ${keep} · a borrar ${remove.length} (${(remove.reduce((t, a) => t + (a.bytes || 0), 0) / 1048576).toFixed(1)} MB)`);
  console.table(byFolder);
  if (!process.argv.includes('--apply')) return;
  fs.mkdirSync(__dirname + '/../backups-local', { recursive: true });
  fs.writeFileSync(__dirname + '/../backups-local/cloudinary-borrados-' + new Date().toISOString().slice(0, 10) + '.json', JSON.stringify(remove, null, 2));
  for (const group of ['image/upload', 'image/authenticated', 'image/private', 'video/upload', 'raw/upload']) {
    const [resource_type, type] = group.split('/');
    const ids = remove.filter(a => a.resource_type === resource_type && a.type === type).map(a => a.id);
    for (let i = 0; i < ids.length; i += 100) {
      const r = await cloudinary.api.delete_resources(ids.slice(i, i + 100), { resource_type, type, invalidate: true });
      const failed = Object.entries(r.deleted).filter(([, v]) => v !== 'deleted');
      console.log(`${group}: ${ids.slice(i, i + 100).length - failed.length} borrados${failed.length ? `, fallaron ${failed.length}` : ''}`);
    }
  }
  for (const folder of ['samples/landscapes', 'samples/animals', 'samples/food', 'samples/ecommerce', 'samples/people', 'samples', 'gestion-ingresos/events', 'gestion-ingresos/profiles', 'gestion-ingresos/receipts']) {
    await cloudinary.api.delete_folder(folder).then(() => console.log('carpeta vacía eliminada:', folder)).catch(() => {});
  }
})().catch(e => { console.error('ERR', e.message || e); process.exit(1); });
