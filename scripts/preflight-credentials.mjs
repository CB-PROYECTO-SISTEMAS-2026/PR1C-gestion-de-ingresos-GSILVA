import 'dotenv/config';
import pg from 'pg';

if (!process.env.DATABASE_URL) throw new Error('DATABASE_URL no está configurada.');
const client = new pg.Client({ connectionString: process.env.DATABASE_URL, ssl: { rejectUnauthorized: false } });
try {
  await client.connect();
  const credentials = await client.query('SELECT count(*)::int AS total FROM access_credentials');
  const duplicates = await client.query(`
    SELECT count(*)::int AS total FROM (
      SELECT ticket_id FROM access_credentials
      WHERE ticket_id IS NOT NULL AND status IN ('ASIGNADO', 'ACTIVO')
      GROUP BY ticket_id HAVING count(*) > 1
    ) grouped
  `);
  const column = await client.query("SELECT 1 FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'access_credentials' AND column_name = 'token_ciphertext'");
  const encrypted = column.rowCount ? await client.query('SELECT count(*)::int AS total FROM access_credentials WHERE token_ciphertext IS NOT NULL') : null;
  const result = { credentials: credentials.rows[0].total, activeTicketDuplicates: duplicates.rows[0].total, encryptedTokens: encrypted?.rows[0].total ?? null };
  console.log(JSON.stringify(result));
  if (result.activeTicketDuplicates) process.exitCode = 1;
} finally {
  await client.end();
}
