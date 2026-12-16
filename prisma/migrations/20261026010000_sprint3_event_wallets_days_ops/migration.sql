-- Sprint 3 (90 %). Migración ADITIVA: no elimina tablas, columnas ni filas.
-- Billetera por evento, vencimiento de puntos, eventos multidía, invitaciones generales,
-- trazabilidad de fotografía, inventario por tienda, cierre de caja y liquidación de negocios.
BEGIN;

-- ============================================================
-- 1. Vencimiento de puntos por evento
-- ============================================================
ALTER TABLE "events" ADD COLUMN IF NOT EXISTS "points_expire_at" TIMESTAMPTZ;
ALTER TABLE "events" ADD COLUMN IF NOT EXISTS "points_expiration_processed_at" TIMESTAMPTZ;
UPDATE "events" SET "points_expire_at" = "end_at" + INTERVAL '30 days' WHERE "points_expire_at" IS NULL;
DO $$ BEGIN
  ALTER TABLE "events" ADD CONSTRAINT "chk_events_points_expiry" CHECK ("points_expire_at" IS NULL OR "points_expire_at" >= "end_at");
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

-- ============================================================
-- 2. Días (jornadas) del evento
-- ============================================================
CREATE TABLE IF NOT EXISTS "event_days" (
  "id" BIGSERIAL PRIMARY KEY,
  "event_id" BIGINT NOT NULL REFERENCES "events"("id"),
  "day_date" DATE NOT NULL,
  "name" VARCHAR(120),
  "start_at" TIMESTAMPTZ NOT NULL,
  "end_at" TIMESTAMPTZ NOT NULL,
  "capacity" INTEGER,
  "status" VARCHAR(20) NOT NULL DEFAULT 'ACTIVO',
  "created_at" TIMESTAMPTZ NOT NULL DEFAULT now(),
  "updated_at" TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT "chk_event_days_window" CHECK ("end_at" > "start_at"),
  CONSTRAINT "chk_event_days_capacity" CHECK ("capacity" IS NULL OR "capacity" > 0),
  CONSTRAINT "chk_event_days_status" CHECK ("status" IN ('ACTIVO','CANCELADO')),
  CONSTRAINT "uq_event_days_date" UNIQUE ("event_id", "day_date")
);
CREATE INDEX IF NOT EXISTS "idx_event_days_event_start" ON "event_days"("event_id", "start_at");

-- Cada evento existente pasa a tener una jornada única con su mismo horario.
INSERT INTO "event_days" ("event_id", "day_date", "name", "start_at", "end_at")
SELECT e."id", (e."start_at" AT TIME ZONE 'America/La_Paz')::date, 'Jornada única', e."start_at", e."end_at"
FROM "events" e
WHERE NOT EXISTS (SELECT 1 FROM "event_days" d WHERE d."event_id" = e."id");

CREATE TABLE IF NOT EXISTS "ticket_type_days" (
  "ticket_type_id" BIGINT NOT NULL REFERENCES "ticket_types"("id"),
  "event_day_id" BIGINT NOT NULL REFERENCES "event_days"("id"),
  PRIMARY KEY ("ticket_type_id", "event_day_id")
);
CREATE INDEX IF NOT EXISTS "idx_ticket_type_days_day" ON "ticket_type_days"("event_day_id");

-- Los tipos existentes cubren la jornada única de su evento.
INSERT INTO "ticket_type_days" ("ticket_type_id", "event_day_id")
SELECT tt."id", d."id" FROM "ticket_types" tt JOIN "event_days" d ON d."event_id" = tt."event_id"
ON CONFLICT DO NOTHING;

-- Presencia DENTRO/FUERA por jornada. `event_attendee_state` se conserva como resumen heredado.
CREATE TABLE IF NOT EXISTS "event_day_attendance" (
  "event_day_id" BIGINT NOT NULL REFERENCES "event_days"("id"),
  "user_id" BIGINT NOT NULL REFERENCES "users"("id"),
  "event_id" BIGINT NOT NULL REFERENCES "events"("id"),
  "presence_status" VARCHAR(10) NOT NULL DEFAULT 'FUERA',
  "updated_at" TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY ("event_day_id", "user_id"),
  CONSTRAINT "chk_event_day_attendance_presence" CHECK ("presence_status" IN ('FUERA','DENTRO'))
);
CREATE INDEX IF NOT EXISTS "idx_event_day_attendance_event" ON "event_day_attendance"("event_id", "presence_status");

INSERT INTO "event_day_attendance" ("event_day_id", "user_id", "event_id", "presence_status", "updated_at")
SELECT d."id", s."user_id", s."event_id", s."presence_status", s."updated_at"
FROM "event_attendee_state" s JOIN "event_days" d ON d."event_id" = s."event_id"
ON CONFLICT DO NOTHING;

ALTER TABLE "access_logs" ADD COLUMN IF NOT EXISTS "event_day_id" BIGINT REFERENCES "event_days"("id");
UPDATE "access_logs" l SET "event_day_id" = d."id"
FROM "event_days" d WHERE d."event_id" = l."event_id" AND l."event_day_id" IS NULL;
CREATE INDEX IF NOT EXISTS "idx_access_logs_day_created" ON "access_logs"("event_day_id", "created_at");

-- ============================================================
-- 3. Billetera independiente por evento
-- ============================================================
CREATE TABLE IF NOT EXISTS "event_wallets" (
  "id" BIGSERIAL PRIMARY KEY,
  "user_id" BIGINT NOT NULL REFERENCES "users"("id"),
  "event_id" BIGINT NOT NULL REFERENCES "events"("id"),
  "status" VARCHAR(20) NOT NULL DEFAULT 'ACTIVA',
  "expired_at" TIMESTAMPTZ,
  "expiry_notice_sent_at" TIMESTAMPTZ,
  "created_at" TIMESTAMPTZ NOT NULL DEFAULT now(),
  "updated_at" TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT "uq_event_wallet_user_event" UNIQUE ("user_id", "event_id"),
  CONSTRAINT "chk_event_wallets_status" CHECK ("status" IN ('ACTIVA','EXPIRADA'))
);
CREATE INDEX IF NOT EXISTS "idx_event_wallets_event" ON "event_wallets"("event_id", "status");

-- Una billetera por cada (usuario, evento) que ya tenga movimientos o lotes.
INSERT INTO "event_wallets" ("user_id", "event_id", "created_at")
SELECT "user_id", "event_id", MIN("created_at") FROM "wallet_transactions"
WHERE "event_id" IS NOT NULL GROUP BY "user_id", "event_id"
ON CONFLICT ("user_id", "event_id") DO NOTHING;
INSERT INTO "event_wallets" ("user_id", "event_id", "created_at")
SELECT "user_id", "origin_event_id", MIN("created_at") FROM "wallet_lots"
WHERE "origin_event_id" IS NOT NULL GROUP BY "user_id", "origin_event_id"
ON CONFLICT ("user_id", "event_id") DO NOTHING;

ALTER TABLE "wallet_transactions" ADD COLUMN IF NOT EXISTS "wallet_id" BIGINT REFERENCES "event_wallets"("id");
ALTER TABLE "wallet_lots" ADD COLUMN IF NOT EXISTS "wallet_id" BIGINT REFERENCES "event_wallets"("id");
UPDATE "wallet_transactions" t SET "wallet_id" = w."id"
FROM "event_wallets" w WHERE w."user_id" = t."user_id" AND w."event_id" = t."event_id" AND t."wallet_id" IS NULL;
UPDATE "wallet_lots" l SET "wallet_id" = w."id"
FROM "event_wallets" w WHERE w."user_id" = l."user_id" AND w."event_id" = l."origin_event_id" AND l."wallet_id" IS NULL;
-- Movimientos históricos sin evento quedan con wallet_id NULL: no suman a ninguna billetera
-- de evento y se reportan en docs/DATABASE-CHANGES-SPRINT3.md (consulta de verificación).

CREATE INDEX IF NOT EXISTS "idx_wallet_tx_wallet" ON "wallet_transactions"("wallet_id", "id");
-- Una billetera vence una sola vez: la expiración es idempotente también a nivel SQL.
CREATE UNIQUE INDEX IF NOT EXISTS "uq_wallet_expiration_once" ON "wallet_transactions"("wallet_id") WHERE "type" = 'EXPIRACION';

-- ============================================================
-- 4. Invitaciones generales (entrada, personal UMA, ayudante)
-- ============================================================
ALTER TABLE "invitations" ALTER COLUMN "ticket_id" DROP NOT NULL;
ALTER TABLE "invitations" ADD COLUMN IF NOT EXISTS "kind" VARCHAR(20) NOT NULL DEFAULT 'TICKET';
ALTER TABLE "invitations" ADD COLUMN IF NOT EXISTS "first_name" VARCHAR(100);
ALTER TABLE "invitations" ADD COLUMN IF NOT EXISTS "last_name" VARCHAR(100);
ALTER TABLE "invitations" ADD COLUMN IF NOT EXISTS "role" VARCHAR(30);
ALTER TABLE "invitations" ADD COLUMN IF NOT EXISTS "scope" VARCHAR(30);
ALTER TABLE "invitations" ADD COLUMN IF NOT EXISTS "event_id" BIGINT REFERENCES "events"("id");
ALTER TABLE "invitations" ADD COLUMN IF NOT EXISTS "business_id" BIGINT REFERENCES "businesses"("id");
ALTER TABLE "invitations" ADD COLUMN IF NOT EXISTS "store_id" BIGINT REFERENCES "stores"("id");
ALTER TABLE "invitations" ADD COLUMN IF NOT EXISTS "invited_by" BIGINT REFERENCES "users"("id");
ALTER TABLE "invitations" ADD COLUMN IF NOT EXISTS "accepted_user_id" BIGINT REFERENCES "users"("id");
ALTER TABLE "invitations" ADD COLUMN IF NOT EXISTS "accepted_at" TIMESTAMPTZ;
UPDATE "invitations" i SET "event_id" = t."event_id" FROM "tickets" t WHERE t."id" = i."ticket_id" AND i."event_id" IS NULL;
ALTER TABLE "invitations" DROP CONSTRAINT IF EXISTS "invitations_status_check";
ALTER TABLE "invitations" ADD CONSTRAINT "invitations_status_check" CHECK ("status" IN ('PENDIENTE','ACEPTADA','EXPIRADA','REVOCADA'));
DO $$ BEGIN
  ALTER TABLE "invitations" ADD CONSTRAINT "chk_invitations_kind" CHECK ("kind" IN ('TICKET','STAFF','HELPER'));
  ALTER TABLE "invitations" ADD CONSTRAINT "chk_invitations_target" CHECK (
    ("kind" = 'TICKET' AND "ticket_id" IS NOT NULL) OR ("kind" <> 'TICKET' AND "event_id" IS NOT NULL AND "role" IS NOT NULL));
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
CREATE INDEX IF NOT EXISTS "idx_invitations_email_status" ON "invitations"(lower("email"), "status");

-- ============================================================
-- 5. Identidad: CI normalizado y trazabilidad de fotografía
-- ============================================================
CREATE INDEX IF NOT EXISTS "idx_users_document_key" ON "users"((regexp_replace(upper("document_number"), '[^A-Z0-9]', '', 'g')));
ALTER TABLE "users" ADD COLUMN IF NOT EXISTS "photo_change_allowed_until" TIMESTAMPTZ;
ALTER TABLE "users" ADD COLUMN IF NOT EXISTS "photo_change_ticket_id" BIGINT REFERENCES "support_tickets"("id");

CREATE TABLE IF NOT EXISTS "profile_photo_changes" (
  "id" BIGSERIAL PRIMARY KEY,
  "user_id" BIGINT NOT NULL REFERENCES "users"("id"),
  "previous_asset_id" BIGINT REFERENCES "media_assets"("id"),
  "new_asset_id" BIGINT NOT NULL REFERENCES "media_assets"("id"),
  "actor_user_id" BIGINT NOT NULL REFERENCES "users"("id"),
  "mode" VARCHAR(20) NOT NULL,
  "reason" VARCHAR(255),
  "support_ticket_id" BIGINT REFERENCES "support_tickets"("id"),
  "created_at" TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT "chk_profile_photo_changes_mode" CHECK ("mode" IN ('FREE','AUTHORIZED','INITIAL'))
);
CREATE INDEX IF NOT EXISTS "idx_profile_photo_changes_user" ON "profile_photo_changes"("user_id", "created_at");

ALTER TABLE "support_tickets" DROP CONSTRAINT IF EXISTS "support_category_check";
ALTER TABLE "support_tickets" ADD CONSTRAINT "support_category_check"
  CHECK ("category" IN ('TICKET','WALLET','PAYMENT','ACCESS','PURCHASE','PHOTO','SETTLEMENT','OTHER'));
-- Un ajuste financiero puede citar el caso de soporte que lo originó.
ALTER TABLE "wallet_transactions" ADD COLUMN IF NOT EXISTS "support_ticket_id" BIGINT REFERENCES "support_tickets"("id");

-- ============================================================
-- 6. Inventario por evento + tienda + producto
-- ============================================================
CREATE TABLE IF NOT EXISTS "store_inventory" (
  "id" BIGSERIAL PRIMARY KEY,
  "event_id" BIGINT NOT NULL REFERENCES "events"("id"),
  "store_id" BIGINT NOT NULL REFERENCES "stores"("id"),
  "product_id" BIGINT NOT NULL REFERENCES "products"("id"),
  "stock_quantity" INTEGER NOT NULL DEFAULT 0,
  "low_stock_threshold" INTEGER NOT NULL DEFAULT 10,
  "is_active" BOOLEAN NOT NULL DEFAULT true,
  "created_at" TIMESTAMPTZ NOT NULL DEFAULT now(),
  "updated_at" TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT "uq_store_inventory" UNIQUE ("event_id", "store_id", "product_id"),
  CONSTRAINT "chk_store_inventory_stock" CHECK ("stock_quantity" >= 0),
  CONSTRAINT "chk_store_inventory_threshold" CHECK ("low_stock_threshold" >= 0)
);
CREATE TABLE IF NOT EXISTS "inventory_movements" (
  "id" BIGSERIAL PRIMARY KEY,
  "inventory_id" BIGINT NOT NULL REFERENCES "store_inventory"("id"),
  "type" VARCHAR(20) NOT NULL,
  "quantity_delta" INTEGER NOT NULL,
  "quantity_after" INTEGER NOT NULL,
  "actor_user_id" BIGINT NOT NULL REFERENCES "users"("id"),
  "sale_id" BIGINT REFERENCES "sales"("id"),
  "reason" VARCHAR(255),
  "created_at" TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT "chk_inventory_movements_type" CHECK ("type" IN ('INITIAL','ADJUSTMENT','SALE','RESTOCK','CORRECTION')),
  CONSTRAINT "chk_inventory_movements_after" CHECK ("quantity_after" >= 0)
);
CREATE INDEX IF NOT EXISTS "idx_inventory_movements_inventory" ON "inventory_movements"("inventory_id", "id");

-- ============================================================
-- 7. Cierre operativo de caja (recargas y devoluciones)
-- ============================================================
CREATE TABLE IF NOT EXISTS "cash_sessions" (
  "id" BIGSERIAL PRIMARY KEY,
  "event_id" BIGINT NOT NULL REFERENCES "events"("id"),
  "operator_user_id" BIGINT NOT NULL REFERENCES "users"("id"),
  "role" VARCHAR(30) NOT NULL,
  "status" VARCHAR(20) NOT NULL DEFAULT 'OPEN',
  "opened_at" TIMESTAMPTZ NOT NULL DEFAULT now(),
  "closed_at" TIMESTAMPTZ,
  "expected_amount" NUMERIC(12,2),
  "declared_amount" NUMERIC(12,2),
  "difference" NUMERIC(12,2),
  "notes" TEXT,
  "reviewed_by" BIGINT REFERENCES "users"("id"),
  "reviewed_at" TIMESTAMPTZ,
  "review_notes" TEXT,
  "created_at" TIMESTAMPTZ NOT NULL DEFAULT now(),
  "updated_at" TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT "chk_cash_sessions_role" CHECK ("role" IN ('RECARGADOR','REFUND_OPERATOR')),
  CONSTRAINT "chk_cash_sessions_status" CHECK ("status" IN ('OPEN','SUBMITTED','REVIEWED','CLOSED'))
);
CREATE UNIQUE INDEX IF NOT EXISTS "uq_cash_session_open" ON "cash_sessions"("event_id", "operator_user_id") WHERE "status" = 'OPEN';
CREATE INDEX IF NOT EXISTS "idx_cash_sessions_event_status" ON "cash_sessions"("event_id", "status");
ALTER TABLE "wallet_transactions" ADD COLUMN IF NOT EXISTS "cash_session_id" BIGINT REFERENCES "cash_sessions"("id");
CREATE INDEX IF NOT EXISTS "idx_wallet_tx_cash_session" ON "wallet_transactions"("cash_session_id");

-- ============================================================
-- 8. Liquidación de negocios
-- ============================================================
ALTER TABLE "event_assignments" ADD COLUMN IF NOT EXISTS "can_pay_settlements" BOOLEAN NOT NULL DEFAULT false;

CREATE TABLE IF NOT EXISTS "business_settlements" (
  "id" BIGSERIAL PRIMARY KEY,
  "code" VARCHAR(20) NOT NULL UNIQUE,
  "event_id" BIGINT NOT NULL REFERENCES "events"("id"),
  "business_id" BIGINT NOT NULL REFERENCES "businesses"("id"),
  "status" VARCHAR(20) NOT NULL DEFAULT 'PENDING',
  "period_start" TIMESTAMPTZ,
  "period_end" TIMESTAMPTZ NOT NULL,
  "sales_count" INTEGER NOT NULL DEFAULT 0,
  "gross_points" NUMERIC(12,2) NOT NULL DEFAULT 0,
  "points_per_bob" NUMERIC(12,4) NOT NULL DEFAULT 1,
  "gross_amount" NUMERIC(12,2) NOT NULL DEFAULT 0,
  "adjustments_amount" NUMERIC(12,2) NOT NULL DEFAULT 0,
  "commission_rate" NUMERIC(6,4) NOT NULL DEFAULT 0,
  "commission_amount" NUMERIC(12,2) NOT NULL DEFAULT 0,
  "net_payable" NUMERIC(12,2) NOT NULL DEFAULT 0,
  "requested_by" BIGINT NOT NULL REFERENCES "users"("id"),
  "requested_at" TIMESTAMPTZ NOT NULL DEFAULT now(),
  "reviewed_by" BIGINT REFERENCES "users"("id"),
  "reviewed_at" TIMESTAMPTZ,
  "review_reason" TEXT,
  "paid_by" BIGINT REFERENCES "users"("id"),
  "paid_at" TIMESTAMPTZ,
  "recipient_user_id" BIGINT REFERENCES "users"("id"),
  "recipient_name_snapshot" VARCHAR(200),
  "recipient_ci_snapshot" VARCHAR(30),
  "cash_session_id" BIGINT REFERENCES "cash_sessions"("id"),
  "notes" TEXT,
  "created_at" TIMESTAMPTZ NOT NULL DEFAULT now(),
  "updated_at" TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT "chk_settlements_status" CHECK ("status" IN ('PENDING','APPROVED','PAID','REJECTED')),
  CONSTRAINT "chk_settlements_amounts" CHECK ("gross_points" >= 0 AND "net_payable" >= 0 AND "commission_rate" >= 0 AND "commission_rate" < 1),
  CONSTRAINT "chk_settlements_paid" CHECK ("status" <> 'PAID' OR ("paid_by" IS NOT NULL AND "paid_at" IS NOT NULL AND "recipient_user_id" IS NOT NULL))
);
-- Solo una liquidación abierta (pendiente o aprobada) por negocio y evento: impide cobrar dos veces el mismo periodo.
CREATE UNIQUE INDEX IF NOT EXISTS "uq_settlement_open" ON "business_settlements"("event_id", "business_id") WHERE "status" IN ('PENDING','APPROVED');
CREATE INDEX IF NOT EXISTS "idx_settlements_event_status" ON "business_settlements"("event_id", "status");

COMMIT;
