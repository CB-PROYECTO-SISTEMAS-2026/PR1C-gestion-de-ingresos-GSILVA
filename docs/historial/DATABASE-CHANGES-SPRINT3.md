# Cambios de base de datos Sprint 3, parte 1

Aplicados el 2026-10-13 mediante `prisma migrate deploy` a la base configurada en `.env`. `prisma migrate status` confirmó siete migraciones aplicadas y esquema al día. No se ejecutaron reset, `db push`, `DROP` ni borrados masivos.

## `20261013010000_sprint3_wallet_products`

- `products.is_active BOOLEAN NOT NULL DEFAULT true`: conserva disponibles los tres productos previos.
- `products.updated_at TIMESTAMPTZ NOT NULL DEFAULT now()`.
- `wallet_transactions.operation_key VARCHAR(64)` e índice único: identifica recargas repetidas por reintento.
- Índice único parcial `uq_wallet_reversal_once` sobre `related_transaction_id` para `type='REVERSION'`: impide dos inversos de una recarga.

No se duplicaron `wallet_transactions`, `wallet_lots`, `transaction_allocations`, `products` ni `helper_assignments`. Los importes existentes siguen en `NUMERIC(12,2)` y la suma de movimientos es la fuente del saldo.

## `20261013020000_sprint3_reconcile_legacy_lots`

La inspección previa detectó una compra heredada de −15 con una asignación de lote de −15, pero el lote todavía decía 500 disponibles. La migración ajusta `remaining_amount = original_amount + débitos asignados` **solo** si el lote aún conserva exactamente el importe original y el resultado no es negativo. En esta base se corrigió un lote de 500 a 485; el ledger histórico y la asignación no cambiaron. La suma posterior de movimientos y la de remanentes es 485.

El vencimiento `expires_at` de nuevas recargas se prepara como `events.end_at + 30 días`. La ejecución automática de vencimientos no forma parte de S3-01..14. Para ventas y devoluciones, la política de consumo se selecciona con `WALLET_CONSUMPTION_POLICY=GLOBAL` (predeterminado) o `SAME_EVENT`; los lotes conservan `origin_event_id`. Los débitos consumen primero el lote con vencimiento más próximo y se registran en `transaction_allocations`. No hizo falta una migración nueva para S3-09..14 porque `sales`, `sale_items`, `refunds` y las relaciones de ledger ya existían.

## Verificación

`prisma generate`, `prisma migrate deploy` y `prisma migrate status` terminaron correctamente. Para volver a verificar: `npx.cmd prisma migrate status`. No ejecutar suites de integración con fixtures contra Railway; usar una base PostgreSQL desechable cuando esté disponible.

La prueba concurrente `test/password-reset.integration.spec.ts` requiere `S3_TEST_DATABASE_URL` hacia una base PostgreSQL descartable, distinta de `DATABASE_URL` y con las migraciones aplicadas. Se ejecuta con `npm.cmd run test:integration -w apps/api`; sin esa variable queda omitida.

---

# Cambios de base de datos Sprint 3, parte 2 (90 %)

## Estado de aplicación

| Base | Estado |
|---|---|
| PostgreSQL local desechable (`gestion`, `gestion_test`, `gestion_e2e`) | Aplicada con `prisma migrate deploy` el 2026-10-26/27. Pruebas y demo E2E ejecutadas sobre ella. |
| Railway (desarrollo compartido, `.env`) | **NO APLICADA / NO VERIFICADO.** Durante la sesión la base devolvió `P1001` / `ECONNRESET`. Aplicarla manualmente (ver abajo). |

No se ejecutó `migrate reset`, `db push`, `DROP TABLE`, `TRUNCATE` ni borrados. Las migraciones anteriores no se tocaron.

## `20261026010000_sprint3_event_wallets_days_ops`

Migración **aditiva** en una sola transacción (`BEGIN … COMMIT`), re-ejecutable (`IF NOT EXISTS`). Las únicas operaciones que alteran objetos existentes **amplían** lo permitido sin borrar datos:

- `invitations.ticket_id` pasa a aceptar NULL (las invitaciones de personal y ayudantes no tienen entrada).
- `invitations_status_check` se reemplaza para admitir también `REVOCADA`.
- `support_category_check` se reemplaza para admitir también `PHOTO` y `SETTLEMENT`.

| Bloque | Objetos | Relleno de datos existentes |
|---|---|---|
| Vencimiento de puntos | `events.points_expire_at`, `events.points_expiration_processed_at`, `chk_events_points_expiry` (≥ `end_at`) | `points_expire_at = end_at + 30 días` |
| Eventos multidía | `event_days`, `ticket_type_days`, `event_day_attendance`, `access_logs.event_day_id` | Cada evento recibe una jornada única con su horario; cada tipo de entrada la cubre; la presencia y los registros de acceso se asocian a esa jornada. `event_attendee_state` se conserva como resumen. |
| Billetera por evento | `event_wallets` (único `user_id + event_id`), `wallet_transactions.wallet_id`, `wallet_lots.wallet_id`, `uq_wallet_expiration_once` | Una billetera por cada (usuario, evento) con movimientos o lotes; movimientos y lotes enlazados por `event_id` / `origin_event_id`. |
| Invitaciones | `invitations.kind` (TICKET/STAFF/HELPER), nombre, rol, alcance, evento, negocio, tienda, `invited_by`, `accepted_user_id`, `accepted_at`, `chk_invitations_target` | Las invitaciones existentes quedan como `TICKET`. |
| Identidad | `idx_users_document_key`, `users.photo_change_allowed_until`, `users.photo_change_ticket_id`, `profile_photo_changes`, `wallet_transactions.support_ticket_id` | — |
| Inventario | `store_inventory` (stock ≥ 0, umbral, único evento+tienda+producto), `inventory_movements` (INITIAL/ADJUSTMENT/SALE/RESTOCK/CORRECTION) | — (los productos previos no tienen stock controlado hasta que el negocio lo registre) |
| Caja | `cash_sessions` (OPEN/SUBMITTED/REVIEWED/CLOSED), `uq_cash_session_open`, `wallet_transactions.cash_session_id` | — |
| Liquidaciones | `event_assignments.can_pay_settlements`, `business_settlements` (PENDING/APPROVED/PAID/REJECTED), `uq_settlement_open` | — |

## Movimientos heredados (billetera global → billetera por evento)

Hasta Sprint 3 parte 1 existía `WALLET_CONSUMPTION_POLICY=GLOBAL`: una venta en el evento B podía consumir puntos recargados en el evento A. La migración **no reescribe** el ledger: cada movimiento queda en la billetera de su propio `event_id`. Por eso, en una base que usó la política global, alguna billetera de evento podría mostrar saldo negativo, y los movimientos sin `event_id` quedan con `wallet_id NULL` (no suman a ninguna billetera de evento).

Consultas de verificación (solo lectura) para ejecutar **después** de aplicar la migración:

```sql
-- 1. Movimientos sin billetera de evento (históricos sin event_id)
SELECT id, user_id, type, amount, created_at FROM wallet_transactions WHERE wallet_id IS NULL ORDER BY id;

-- 2. Billeteras de evento con saldo negativo (consumo cruzado heredado)
SELECT w.id, w.user_id, w.event_id, SUM(t.amount) AS saldo
FROM event_wallets w JOIN wallet_transactions t ON t.wallet_id = w.id
GROUP BY w.id HAVING SUM(t.amount) < 0;

-- 3. Totales: la suma global no cambia con la migración
SELECT SUM(amount) AS total_ledger,
       SUM(amount) FILTER (WHERE wallet_id IS NOT NULL) AS total_en_billeteras
FROM wallet_transactions;
```

Si las consultas 1 o 2 devuelven filas, la corrección se hace con un **ajuste manual auditado** desde *Administración → Billeteras* citando el caso de soporte `SUP-…`, nunca editando filas directamente. Las bases locales se crearon desde cero (sin movimientos heredados), así que estas consultas solo son significativas en Railway: **pendiente de ejecutar allí**.

## Cómo aplicarla en Railway

```bash
# 1. Respaldo previo (obligatorio)
pg_dump "$DATABASE_URL" -Fc -f respaldo-antes-sprint3.dump
# 2. Ver estado y aplicar solo migraciones pendientes
npx prisma migrate status
npx prisma migrate deploy
# 3. Verificar
npx prisma migrate status
# y ejecutar las tres consultas de verificación de arriba
```

No usar `migrate dev` contra Railway (puede proponer un reset si detecta deriva).
