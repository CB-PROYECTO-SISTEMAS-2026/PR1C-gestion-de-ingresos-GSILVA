// Prepara la base en un contenedor o en la nube: aplica las migraciones y, si está vacía, carga la demostración.
// Nunca borra datos existentes, salvo que DEMO_AUTO_REFRESH=true: entonces vuelve a crear la demostración cuando el
// festival «en curso» ya terminó, para que un sitio publicado siga teniendo una jornada activa.
import { spawnSync } from 'node:child_process';
import pg from 'pg';

const run = (args) => {
  const { status } = spawnSync(process.execPath, args, { stdio: 'inherit' });
  if (status !== 0) process.exit(status ?? 1);
};

run(['node_modules/prisma/build/index.js', 'migrate', 'deploy']);

const client = new pg.Client({ connectionString: process.env.DATABASE_URL });
await client.connect();
const { rows: [state] } = await client.query('SELECT COUNT(*)::int AS events, (SELECT end_at < now() FROM events ORDER BY id LIMIT 1) AS ended FROM events');
await client.end();

const refresh = process.env.DEMO_AUTO_REFRESH === 'true' && state.ended;
if (state.events && !refresh) console.log(`La base ya tiene ${state.events} eventos: se conservan los datos.`);
else if (process.env.DEMO_SEED !== 'true') console.log('Base vacía. Define DEMO_SEED=true para cargar la demostración.');
else run(['node_modules/tsx/dist/cli.mjs', 'prisma/demo-seed.ts']);
