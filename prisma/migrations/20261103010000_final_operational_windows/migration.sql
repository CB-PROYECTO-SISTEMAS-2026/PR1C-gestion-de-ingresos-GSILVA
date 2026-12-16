-- Entrega final. Migración ADITIVA: no elimina tablas, columnas ni filas.
-- Ventanas operativas por asignación, cobertura por jornada, ajustes de liquidación trazables
-- y restricciones únicas que protegen operaciones críticas contra duplicados.
BEGIN;

-- ============================================================
-- 1. Ventana operativa de cada asignación
-- ============================================================
-- NULL en ambas = horario automático según el rol (p. ej. recargador: 1 h antes de cada jornada hasta 1 h después).
-- Con valores = horario personalizado elegido por administración al asignar.
ALTER TABLE "event_assignments" ADD COLUMN IF NOT EXISTS "active_from" TIMESTAMPTZ;
ALTER TABLE "event_assignments" ADD COLUMN IF NOT EXISTS "active_until" TIMESTAMPTZ;
DO $$ BEGIN
  ALTER TABLE "event_assignments" ADD CONSTRAINT "chk_event_assignments_window"
    CHECK ("active_from" IS NULL OR "active_until" IS NULL OR "active_until" > "active_from");
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

-- Jornadas que cubre una asignación. Sin filas = cubre todo el evento.
CREATE TABLE IF NOT EXISTS "event_assignment_days" (
  "assignment_id" BIGINT NOT NULL REFERENCES "event_assignments"("id"),
  "event_day_id" BIGINT NOT NULL REFERENCES "event_days"("id"),
  PRIMARY KEY ("assignment_id", "event_day_id")
);
CREATE INDEX IF NOT EXISTS "idx_event_assignment_days_day" ON "event_assignment_days"("event_day_id");
CREATE INDEX IF NOT EXISTS "idx_event_assignments_user_status" ON "event_assignments"("user_id", "status");

-- ============================================================
-- 2. Ajustes de liquidación con motivo y responsable
-- ============================================================
ALTER TABLE "business_settlements" ADD COLUMN IF NOT EXISTS "adjustments_reason" TEXT;
ALTER TABLE "business_settlements" ADD COLUMN IF NOT EXISTS "adjusted_by" BIGINT REFERENCES "users"("id");
ALTER TABLE "business_settlements" ADD COLUMN IF NOT EXISTS "adjusted_at" TIMESTAMPTZ;

-- ============================================================
-- 3. Integridad: la base impide duplicados aunque falle la lógica de la aplicación
-- ============================================================
-- Se crean solo si los datos existentes ya cumplen la regla, para que la migración nunca falle en una base con historial.
DO $$ BEGIN
  -- Una asignación activa por persona, evento, rol y especialidad.
  IF NOT EXISTS (SELECT 1 FROM "event_assignments" WHERE "status" = 'ACTIVA' GROUP BY "event_id", "user_id", "role", COALESCE("scope", '') HAVING COUNT(*) > 1) THEN
    CREATE UNIQUE INDEX IF NOT EXISTS "uq_event_assignment_active" ON "event_assignments"("event_id", "user_id", "role", COALESCE("scope", '')) WHERE "status" = 'ACTIVA';
  END IF;
  -- Un ayudante trabaja en una sola tienda a la vez dentro de un evento.
  IF NOT EXISTS (SELECT 1 FROM "helper_assignments" WHERE "status" = 'ACTIVA' GROUP BY "event_id", "user_id" HAVING COUNT(*) > 1) THEN
    CREATE UNIQUE INDEX IF NOT EXISTS "uq_helper_assignment_active" ON "helper_assignments"("event_id", "user_id") WHERE "status" = 'ACTIVA';
  END IF;
  -- Una operación se revierte una sola vez.
  IF NOT EXISTS (SELECT 1 FROM "wallet_transactions" WHERE "type" = 'REVERSION' AND "related_transaction_id" IS NOT NULL GROUP BY "related_transaction_id" HAVING COUNT(*) > 1) THEN
    CREATE UNIQUE INDEX IF NOT EXISTS "uq_wallet_reversal_once" ON "wallet_transactions"("related_transaction_id") WHERE "type" = 'REVERSION';
  END IF;
  -- Una entrada tiene como máximo una credencial activa (manilla o QR virtual).
  IF NOT EXISTS (SELECT 1 FROM "access_credentials" WHERE "status" = 'ACTIVO' AND "ticket_id" IS NOT NULL GROUP BY "ticket_id" HAVING COUNT(*) > 1) THEN
    CREATE UNIQUE INDEX IF NOT EXISTS "uq_credential_active_ticket" ON "access_credentials"("ticket_id") WHERE "status" = 'ACTIVO' AND "ticket_id" IS NOT NULL;
  END IF;
  -- Cada movimiento de billetera respalda como máximo una devolución y una venta.
  IF NOT EXISTS (SELECT 1 FROM "refunds" GROUP BY "wallet_transaction_id" HAVING COUNT(*) > 1) THEN
    CREATE UNIQUE INDEX IF NOT EXISTS "uq_refunds_wallet_tx" ON "refunds"("wallet_transaction_id");
  END IF;
  IF NOT EXISTS (SELECT 1 FROM "sales" WHERE "wallet_transaction_id" IS NOT NULL GROUP BY "wallet_transaction_id" HAVING COUNT(*) > 1) THEN
    CREATE UNIQUE INDEX IF NOT EXISTS "uq_sales_wallet_tx" ON "sales"("wallet_transaction_id") WHERE "wallet_transaction_id" IS NOT NULL;
  END IF;
END $$;

-- Consultas frecuentes de paneles y reportes.
CREATE INDEX IF NOT EXISTS "idx_events_status_window" ON "events"("status", "start_at", "end_at");
CREATE INDEX IF NOT EXISTS "idx_cash_sessions_operator" ON "cash_sessions"("operator_user_id", "status");

COMMIT;
