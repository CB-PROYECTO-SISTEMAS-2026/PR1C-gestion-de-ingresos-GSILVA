# Cambios de base de datos, Sprint 2

La migración existente `20260924010000_sprint2_ticket_sales` añadió compras, tipos de entrada, comprobantes y relaciones de medios. Esta sesión añadió `20261005010000_access_credentials_tokens`.

## Migración de credenciales

1. `access_credentials.token_ciphertext TEXT NULL`: permite reimprimir lotes nuevos y entregar el QR virtual solo al beneficiario. El texto se cifra con AES-256-GCM; el token aleatorio de 32 bytes se busca exclusivamente mediante `token_hash` SHA-256.
2. Índice parcial `uq_access_credentials_one_active_ticket`: impide que un ticket tenga más de una credencial con estado `ASIGNADO` o `ACTIVO`.

La migración es aditiva. No modifica ni borra credenciales existentes. Prisma no expresa índices parciales en `schema.prisma`; el SQL versionado es la fuente de verdad para ese índice. El servicio bloquea el evento en operaciones físicas y actualiza la credencial anterior, la nueva y el historial dentro de una transacción.

## Aplicación a Railway de desarrollo

El 2026-10-05 se ejecutó `scripts/preflight-credentials.mjs`: 3 credenciales, 0 duplicados activos. Se guardó un respaldo lógico de datos en `backups/pre-sprint2-credentials-20261005.sql` (25 163 bytes, ignorado por Git), creado con `scripts/backup-db.mjs`; contiene datos personales. Después se ejecutó `npx prisma migrate deploy` y `prisma migrate status` confirmó cinco migraciones aplicadas. El respaldo de esta sesión es de **datos**, no reemplaza el respaldo completo `pg_dump` documentado para Sprint 2 anterior.

Las 3 credenciales previas conservaron `token_ciphertext = NULL`. El token original no se puede obtener desde SHA-256, por lo que esas etiquetas no pueden reimprimirse desde el nuevo endpoint. No se regeneraron ni invalidaron automáticamente.

## Otra base

```powershell
npm.cmd run prisma:generate
node scripts/preflight-credentials.mjs
npx.cmd prisma migrate status
# Crear antes un respaldo completo compatible con esa base.
npx.cmd prisma migrate deploy
node scripts/preflight-credentials.mjs
```

Mantén `AUTH_SECRET` estable: actualmente de él se deriva la clave de cifrado de credenciales. Rotarlo sin migrar los ciphertext impide leer QR ya emitidos. No registres tokens ni `token_ciphertext` en logs o exports.
