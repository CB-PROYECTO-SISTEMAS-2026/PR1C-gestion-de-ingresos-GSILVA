// PostgreSQL local sin Docker ni instalación (paquete embedded-postgres).
// Los datos persisten en .local-db/data (ignorado por Git). Ctrl+C la detiene limpiamente.
import EmbeddedPostgres from 'embedded-postgres';
import { existsSync } from 'node:fs';
import { resolve } from 'node:path';

const port = Number(process.env.LOCAL_DB_PORT || 5433);
const databaseDir = resolve('.local-db/data');
// UTF-8 explícito: con la configuración regional de Windows initdb elegiría WIN1252 y rechazaría caracteres como emojis.
// Solo aplica al crear la base por primera vez; una base existente conserva su codificación.
const pg = new EmbeddedPostgres({ databaseDir, user: 'uma', password: 'uma_local', port, persistent: true, initdbFlags: ['--encoding=UTF8', '--locale=C'] });

if (!existsSync(databaseDir)) {
  console.log('Creando base local por primera vez…');
  await pg.initialise();
}
await pg.start();
const client = pg.getPgClient();
await client.connect();
const { rowCount } = await client.query("SELECT 1 FROM pg_database WHERE datname = 'gestion'");
await client.end();
if (!rowCount) await pg.createDatabase('gestion');
console.log(`PostgreSQL local listo: postgresql://uma:uma_local@localhost:${port}/gestion`);
console.log('Deja esta terminal abierta. Ctrl+C para detenerla.');

let stopping = false;
async function stop() {
  if (stopping) return;
  stopping = true;
  await pg.stop();
  process.exit(0);
}
process.on('SIGINT', stop);
process.on('SIGTERM', stop);
setInterval(() => {}, 1 << 30);
