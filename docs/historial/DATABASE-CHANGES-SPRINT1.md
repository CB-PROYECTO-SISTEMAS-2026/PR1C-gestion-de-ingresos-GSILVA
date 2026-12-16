# Cambios de base de datos — Sprint 1

## Estado inicial encontrado

La introspección entregada contiene 33 tablas y separa correctamente identidad, organizaciones, eventos, asignaciones, entradas, accesos, wallet, negocios, notificaciones y auditoría. Se conservaron `users`, `events`, `event_assignments` y `media_assets`. `media_assets` ya soportía proveedor, `public_id`, URL, MIME, tamaño, checksum y usuario que subió; no se creó una tabla duplicada.

El diseño inicial delegaba contraseña a Keycloak mediante `keycloak_id NOT NULL`. Sprint 1 exige autenticación propia NestJS para la SPA. El campo heredado se mantiene para compatibilidad y las cuentas nuevas reciben UUID; queda documentado como legado, sin destruir datos Neon Pulse.

## Clasificación

| Decisión | Elementos |
|---|---|
| Mantener | `users`, `events`, `event_assignments`, `media_assets`, organizaciones y módulos futuros |
| Modificar aditivamente | `users`, `media_assets` |
| Agregar | `password_reset_tokens`, índices de autenticación/asignación |
| Deprecar gradualmente | dependencia funcional de Keycloak; no se elimina `keycloak_id` |

## Cambios realizados por migración

`20260922000000_baseline` conserva el DDL inicial completo para bases nuevas. En la Railway existente se marca como aplicado, sin ejecutar DDL destructivo.

`20260922010000_sprint1_identity` agrega:

- `users.password_hash` nullable para no bloquear cuentas heredadas.
- `users.global_role` (`ADMIN`/`USER`).
- `terms_accepted_at`, `email_verified_at`, `last_login_at`.
- metadatos de asset: `original_filename`, `width`, `height`, `resource_type`.
- `password_reset_tokens` con token hash único, expiración, uso y FK con cascade limitado a la entidad de token.
- índice único case-insensitive de email.
- índice parcial lógico para búsqueda de asignaciones activas.
- check de rol global.

`20260922020000_seed_role_support` documenta en PostgreSQL la compatibilidad de `keycloak_id` y la separación entre rol global y asignación.

## Conectividad y respaldo de esta ejecución

Se detectó que el contenedor no incluía `pg_dump`; se preparó `scripts/backup-db.mjs` para un respaldo lógico previo y se excluyó `backups/` del paquete. La conexión TCP al host público Railway fue bloqueada por DNS/red del entorno (`EAI_AGAIN`), por lo que **no se ejecutó backup, `db pull`, baseline, migración ni seed sobre Railway durante esta sesión**. El schema usado es la introspección Prisma adjunta y el DDL entregado en `database-handoff.zip`.

Antes de aplicar en una máquina con acceso:

```bash
set -a; . ./.env; set +a
node scripts/backup-db.mjs backups/pre-sprint1-data.sql
npx prisma db pull --print > backups/live-introspection.prisma
npx prisma migrate resolve --applied 20260922000000_baseline
npx prisma migrate deploy
```

Revisar el diff de `live-introspection.prisma` antes del deploy si la base cambió después del handoff.

## Pendientes

- Decidir cuándo retirar Keycloak definitivamente.
- Agregar política de revocación de sesiones si la operación la requiere.
- Modelar permisos finos/auditoría de Sprint 2 sin reemplazar el historial actual.
