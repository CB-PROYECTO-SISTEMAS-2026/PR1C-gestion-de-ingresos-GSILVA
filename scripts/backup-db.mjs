import 'dotenv/config';
import pg from 'pg';
import { mkdir, writeFile } from 'node:fs/promises';
import { dirname } from 'node:path';

const { Client } = pg;
const target = process.argv[2];
if (!target || !process.env.DATABASE_URL) throw new Error('Uso: node backup-db.mjs <archivo> con DATABASE_URL configurada');

const quote = (v) => {
  if (v === null) return 'NULL';
  if (typeof v === 'number' || typeof v === 'bigint') return String(v);
  if (typeof v === 'boolean') return v ? 'TRUE' : 'FALSE';
  const text = v instanceof Date ? v.toISOString() : typeof v === 'object' ? JSON.stringify(v) : String(v);
  return `'${text.replaceAll("'", "''")}'`;
};

// La base local (embedded-postgres) no usa SSL; las bases en la nube sí.
const local = ['localhost', '127.0.0.1'].includes(new URL(process.env.DATABASE_URL).hostname);
const client = new Client({ connectionString: process.env.DATABASE_URL, ...(local ? {} : { ssl: { rejectUnauthorized: false } }) });
await client.connect();
const version = (await client.query('select version()')).rows[0].version;
const tables = (await client.query("select tablename from pg_tables where schemaname='public' order by tablename")).rows.map(r => r.tablename);
const out = [`-- Backup lógico previo a Sprint 1`, `-- ${new Date().toISOString()}`, `-- ${version.replaceAll('\n',' ')}`, 'BEGIN;', 'SET CONSTRAINTS ALL DEFERRED;'];
for (const table of tables) {
  const columns = (await client.query(`select column_name from information_schema.columns where table_schema='public' and table_name=$1 order by ordinal_position`, [table])).rows.map(r => r.column_name);
  const rows = (await client.query(`SELECT * FROM "${table.replaceAll('"','""')}"`)).rows;
  for (const row of rows) out.push(`INSERT INTO "${table}" (${columns.map(c => `"${c}"`).join(',')}) VALUES (${columns.map(c => quote(row[c])).join(',')}) ON CONFLICT DO NOTHING;`);
}
out.push('COMMIT;', '');
await mkdir(dirname(target), { recursive: true });
await writeFile(target, out.join('\n'), { mode: 0o600 });
await client.end();
console.log(JSON.stringify({ ok: true, tables: tables.length, output: target }));
