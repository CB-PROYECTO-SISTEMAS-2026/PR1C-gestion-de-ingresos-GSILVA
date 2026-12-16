// Genera database/seed.sql a partir de la base de DATABASE_URL (ejecutar después de `npm run demo:reset`).
// El archivo se carga sobre una base vacía a la que solo se le aplicó database/schema.sql:
//   psql -d gestion -f database/schema.sql && psql -d gestion -f database/seed.sql
// Las tablas van en orden de dependencia (padres antes que hijas). Las claves foráneas que cierran un ciclo
// (p. ej. users ↔ media_assets) se insertan en NULL y se completan al final. No requiere permisos de superusuario.
import 'dotenv/config';
import pg from 'pg';
import { writeFile } from 'node:fs/promises';

const target = process.argv[2] || 'database/seed.sql';
if (!process.env.DATABASE_URL) throw new Error('Falta DATABASE_URL');
const local = ['localhost', '127.0.0.1'].includes(new URL(process.env.DATABASE_URL).hostname);
if (!local) throw new Error('export-seed solo lee una base local de demostración: nunca exportes datos de personas reales.');

const client = new pg.Client({ connectionString: process.env.DATABASE_URL });
// Los valores se leen como texto de PostgreSQL: así no se pierden microsegundos ni precisión numérica.
const all = async (sql, values) => (await client.query({ text: sql, values })).rows;
await client.connect();
await client.query("SET TIME ZONE 'UTC'");

const tables = (await all(`SELECT tablename AS t FROM pg_tables WHERE schemaname = 'public' AND tablename <> '_prisma_migrations' ORDER BY 1`)).map(r => r.t);
const columns = new Map(tables.map(t => [t, []]));
for (const c of await all(`SELECT table_name AS t, column_name AS name, is_nullable = 'YES' AS nullable FROM information_schema.columns WHERE table_schema = 'public' AND is_generated = 'NEVER' ORDER BY table_name, ordinal_position`)) columns.get(c.t)?.push(c);
const foreignKeys = await all(`SELECT c.conrelid::regclass::text AS child, c.confrelid::regclass::text AS parent, array_agg(a.attname::text) AS cols
  FROM pg_constraint c JOIN pg_attribute a ON a.attrelid = c.conrelid AND a.attnum = ANY(c.conkey)
  WHERE c.contype = 'f' AND c.connamespace = 'public'::regnamespace GROUP BY c.oid, c.conrelid, c.confrelid`);
const clean = name => name.replaceAll('"', '');
const links = foreignKeys.map(f => ({ child: clean(f.child), parent: clean(f.parent), cols: f.cols }));
const primaryKey = new Map((await all(`SELECT c.conrelid::regclass::text AS t, array_agg(a.attname::text) AS cols FROM pg_constraint c JOIN pg_attribute a ON a.attrelid = c.conrelid AND a.attnum = ANY(c.conkey) WHERE c.contype = 'p' AND c.connamespace = 'public'::regnamespace GROUP BY c.conrelid`)).map(r => [clean(r.t), r.cols]));

// Orden topológico. Si queda un ciclo, se difiere la tabla a la que le falten solo columnas que aceptan NULL.
const deferred = new Map(); // tabla -> columnas que se completan al final
const defer = link => deferred.set(link.child, new Set([...(deferred.get(link.child) || []), ...link.cols]));
const isNullable = link => link.cols.some(col => columns.get(link.child).find(c => c.name === col).nullable);
for (const link of links) if (link.child === link.parent) defer(link);
const order = [];
let pending = [...tables];
while (pending.length) {
  const blocked = t => links.filter(l => l.child === t && l.parent !== t && pending.includes(l.parent));
  let next = pending.filter(t => !blocked(t).length);
  if (!next.length) {
    const candidate = pending.filter(t => blocked(t).every(isNullable)).sort((a, b) => blocked(a).length - blocked(b).length)[0];
    if (!candidate) throw new Error(`Ciclo de claves foráneas obligatorias entre: ${pending.join(', ')}`);
    blocked(candidate).forEach(defer);
    next = [candidate];
  }
  order.push(...next);
  pending = pending.filter(t => !next.includes(t));
}

const id = name => `"${name.replaceAll('"', '""')}"`;
const literal = value => (value === null ? 'NULL' : `'${value.replaceAll("'", "''")}'`);
const out = [
  '-- QPass · Gestión de Ingresos · Datos de demostración (los mismos que crea `npm run demo:reset`).',
  '-- Cargar en una base VACÍA, después de database/schema.sql. Generado con `npm run db:seed-sql`.',
  `-- Fecha de los datos: ${new Date(Date.now() - 4 * 3_600_000).toISOString().slice(0, 10)} (hora de Bolivia). Para fechas relativas al día actual usa \`npm run demo:reset\`.`,
  '-- Personas, documentos y comprobantes son ficticios. Contraseña de las cuentas: la de DEMO_PASSWORD en .env.example.',
  'BEGIN;',
];
const updates = [];
let total = 0;
for (const table of order) {
  const cols = columns.get(table).map(c => c.name);
  const late = [...(deferred.get(table) || [])];
  const key = primaryKey.get(table) || [];
  const rows = await all(`SELECT ${cols.map(c => `${id(c)}::text AS ${id(c)}`).join(', ')} FROM ${id(table)} AS source ORDER BY ${(key.length ? key : [cols[0]]).map(c => `source.${id(c)}`).join(', ')}`);
  if (!rows.length) continue;
  total += rows.length;
  out.push('', `-- ${table} (${rows.length})`);
  for (let i = 0; i < rows.length; i += 200) {
    out.push(`INSERT INTO ${id(table)} (${cols.map(id).join(', ')}) VALUES`);
    out.push(rows.slice(i, i + 200).map(row => `  (${cols.map(c => literal(late.includes(c) ? null : row[c])).join(', ')})`).join(',\n') + ';');
  }
  for (const row of rows) {
    const set = late.filter(c => row[c] !== null);
    if (set.length) updates.push(`UPDATE ${id(table)} SET ${set.map(c => `${id(c)} = ${literal(row[c])}`).join(', ')} WHERE ${key.map(c => `${id(c)} = ${literal(row[c])}`).join(' AND ')};`);
  }
}
if (updates.length) out.push('', '-- Referencias circulares', ...updates);

// Los identificadores se insertaron a mano: se adelantan las secuencias para que los registros nuevos no choquen.
const sequences = await all(`SELECT table_name AS t, column_name AS c FROM information_schema.columns WHERE table_schema = 'public' AND (column_default LIKE 'nextval%' OR is_identity = 'YES') ORDER BY 1`);
out.push('', '-- Secuencias');
for (const { t, c } of sequences) if (columns.has(t)) out.push(`SELECT setval(pg_get_serial_sequence('${id(t)}', '${c}'), COALESCE((SELECT MAX(${id(c)}) FROM ${id(t)}), 0) + 1, false);`);
out.push('COMMIT;', '');
await writeFile(target, out.join('\n'), 'utf8');
await client.end();
console.log(JSON.stringify({ ok: true, tables: order.length, rows: total, output: target }));
