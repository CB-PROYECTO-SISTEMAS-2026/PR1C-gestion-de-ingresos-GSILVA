-- QPass · Gestión de Ingresos · Esquema completo de PostgreSQL (generado de prisma/migrations, en orden).
-- Uso recomendado: npm run db:migrate (Prisma). Este archivo es la referencia SQL equivalente.

-- ===== 20260922000000_baseline =====
-- ============================================================
-- GESTIÓN DE INGRESOS - ESQUEMA POSTGRESQL COMPLETO
-- Diseñado para Railway (PostgreSQL) + Keycloak + Prisma/NestJS
-- ============================================================

CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- ============================================================
-- MÓDULO: MEDIA / ARCHIVOS
-- ============================================================

CREATE TABLE media_assets (
    id              BIGSERIAL PRIMARY KEY,
    provider        VARCHAR(20) NOT NULL CHECK (provider IN ('CLOUDINARY','GCS')),
    public_id       VARCHAR(255) NOT NULL,      -- public_id (Cloudinary) u object_key (GCS)
    url             TEXT NOT NULL,
    mime_type       VARCHAR(100) NOT NULL,
    size_bytes      BIGINT,
    checksum        VARCHAR(128),
    uploaded_by     BIGINT,                     -- FK a users, se agrega luego (evita ciclo)
    created_at      TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- ============================================================
-- MÓDULO: IDENTIDAD
-- ============================================================

CREATE TABLE users (
    id                      BIGSERIAL PRIMARY KEY,
    keycloak_id             UUID UNIQUE NOT NULL,     -- Keycloak maneja auth/password
    first_name              VARCHAR(100) NOT NULL,
    last_name               VARCHAR(100) NOT NULL,
    email                   VARCHAR(255) NOT NULL UNIQUE,
    document_number         VARCHAR(30) UNIQUE,        -- nullable: invitados sin CI aún
    phone                   VARCHAR(30),
    profile_photo_asset_id  BIGINT REFERENCES media_assets(id),
    status                  VARCHAR(20) NOT NULL DEFAULT 'PENDING_INVITE'
                            CHECK (status IN ('PENDING_INVITE','ACTIVE','INACTIVE')),
    created_at              TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at              TIMESTAMPTZ NOT NULL DEFAULT now()
);

ALTER TABLE media_assets ADD CONSTRAINT fk_media_uploaded_by
    FOREIGN KEY (uploaded_by) REFERENCES users(id);

CREATE TABLE organizations (
    id          BIGSERIAL PRIMARY KEY,
    name        VARCHAR(255) NOT NULL,
    tax_id      VARCHAR(50),
    contact_email VARCHAR(255),
    contact_phone VARCHAR(30),
    created_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE organization_members (
    id              BIGSERIAL PRIMARY KEY,
    organization_id BIGINT NOT NULL REFERENCES organizations(id),
    user_id         BIGINT NOT NULL REFERENCES users(id),
    role            VARCHAR(30) NOT NULL DEFAULT 'REPRESENTATIVE',
    created_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
    UNIQUE (organization_id, user_id)
);

-- ============================================================
-- MÓDULO: EVENTOS
-- ============================================================

CREATE TABLE events (
    id                  BIGSERIAL PRIMARY KEY,
    organization_id     BIGINT NOT NULL REFERENCES organizations(id),
    name                VARCHAR(255) NOT NULL,
    description         TEXT,
    logo_asset_id       BIGINT REFERENCES media_assets(id),
    banner_asset_id     BIGINT REFERENCES media_assets(id),
    start_at            TIMESTAMPTZ NOT NULL,
    end_at              TIMESTAMPTZ NOT NULL,
    location            VARCHAR(255),
    max_capacity        INTEGER NOT NULL CHECK (max_capacity > 0),
    access_mode         VARCHAR(20) NOT NULL CHECK (access_mode IN ('PHYSICAL_WRISTBAND','VIRTUAL_QR')),
    wristband_cutoff_at TIMESTAMPTZ,             -- solo aplica si access_mode = PHYSICAL_WRISTBAND
    status              VARCHAR(20) NOT NULL DEFAULT 'PROGRAMADO'
                        CHECK (status IN ('PROGRAMADO','ACTIVO','FINALIZADO','CANCELADO')),
    created_at          TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at          TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX idx_events_status ON events(status);
CREATE INDEX idx_events_organization ON events(organization_id);

-- Rol global del catálogo (no confundir con "ambito/subrol" que va en la asignación)
CREATE TABLE event_assignments (
    id              BIGSERIAL PRIMARY KEY,
    user_id         BIGINT NOT NULL REFERENCES users(id),
    event_id        BIGINT NOT NULL REFERENCES events(id),
    role            VARCHAR(30) NOT NULL CHECK (role IN
                    ('ADMIN','ORGANIZER','SUPERVISOR','RECARGADOR','BUSINESS_USER','HELPER','REFUND_OPERATOR')),
    scope           VARCHAR(30) CHECK (scope IN ('ACCESOS','MANILLAS','AMBOS')), -- solo para SUPERVISOR
    status          VARCHAR(20) NOT NULL DEFAULT 'ACTIVA' CHECK (status IN ('ACTIVA','FINALIZADA')),
    start_date      TIMESTAMPTZ NOT NULL DEFAULT now(),
    end_date        TIMESTAMPTZ,
    created_at      TIMESTAMPTZ NOT NULL DEFAULT now()
);
-- OJO: NO UNIQUE(user_id) -- una persona tiene múltiples asignaciones en el tiempo/eventos
CREATE INDEX idx_event_assignments_user ON event_assignments(user_id);
CREATE INDEX idx_event_assignments_event ON event_assignments(event_id, role);

-- ============================================================
-- MÓDULO: ENTRADAS / COMPRAS
-- ============================================================

CREATE TABLE ticket_types (
    id              BIGSERIAL PRIMARY KEY,
    event_id        BIGINT NOT NULL REFERENCES events(id),
    name            VARCHAR(100) NOT NULL,
    description     TEXT,
    price           NUMERIC(12,2) NOT NULL CHECK (price >= 0),
    is_active       BOOLEAN NOT NULL DEFAULT true,
    created_at      TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE orders (
    id              BIGSERIAL PRIMARY KEY,
    event_id        BIGINT NOT NULL REFERENCES events(id),
    buyer_user_id   BIGINT NOT NULL REFERENCES users(id),
    status          VARCHAR(30) NOT NULL DEFAULT 'ESPERANDO_PAGO' CHECK (status IN
                    ('ESPERANDO_PAGO','COMPROBANTE_ENVIADO','PENDIENTE_APROBACION',
                     'APROBADA','RECHAZADA','CANCELADA','EXPIRADA')),
    reserved_quantity INTEGER NOT NULL DEFAULT 0,
    reservation_expires_at TIMESTAMPTZ,          -- ventana de 30 min mientras paga
    created_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at      TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX idx_orders_event_status ON orders(event_id, status);
CREATE INDEX idx_orders_reservation_expiry ON orders(reservation_expires_at)
    WHERE status = 'ESPERANDO_PAGO';

CREATE TABLE payment_receipts (
    id              BIGSERIAL PRIMARY KEY,
    order_id        BIGINT NOT NULL REFERENCES orders(id),
    asset_id        BIGINT NOT NULL REFERENCES media_assets(id),
    reviewed_by     BIGINT REFERENCES users(id),
    reviewed_at     TIMESTAMPTZ,
    approved        BOOLEAN,
    rejection_reason TEXT,
    created_at      TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE tickets (
    id                  BIGSERIAL PRIMARY KEY,
    order_id            BIGINT NOT NULL REFERENCES orders(id),
    ticket_type_id      BIGINT NOT NULL REFERENCES ticket_types(id),
    event_id            BIGINT NOT NULL REFERENCES events(id),
    beneficiary_user_id BIGINT REFERENCES users(id),     -- nullable si aún no tiene cuenta
    beneficiary_email   VARCHAR(255) NOT NULL,
    status              VARCHAR(20) NOT NULL DEFAULT 'PENDIENTE'
                        CHECK (status IN ('PENDIENTE','VALIDA','CANCELADA')),
    access_mode         VARCHAR(20) CHECK (access_mode IN ('PHYSICAL','VIRTUAL')), -- se define al confirmar
    created_at          TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at          TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX idx_tickets_event_status ON tickets(event_id, status);
CREATE INDEX idx_tickets_beneficiary_email ON tickets(beneficiary_email);

CREATE TABLE invitations (
    id              BIGSERIAL PRIMARY KEY,
    ticket_id       BIGINT NOT NULL REFERENCES tickets(id),
    email           VARCHAR(255) NOT NULL,
    token           VARCHAR(255) NOT NULL UNIQUE,
    status          VARCHAR(20) NOT NULL DEFAULT 'PENDIENTE' CHECK (status IN ('PENDIENTE','ACEPTADA','EXPIRADA')),
    expires_at      TIMESTAMPTZ NOT NULL,
    created_at      TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- ============================================================
-- MÓDULO: QR / ACCESOS
-- ============================================================

CREATE TABLE qr_batches (
    id              BIGSERIAL PRIMARY KEY,
    event_id        BIGINT NOT NULL REFERENCES events(id),
    quantity        INTEGER NOT NULL,
    reserve_quantity INTEGER NOT NULL DEFAULT 0,
    size_mm         VARCHAR(20),
    created_by      BIGINT NOT NULL REFERENCES users(id),
    pdf_asset_id    BIGINT REFERENCES media_assets(id),
    status          VARCHAR(20) NOT NULL DEFAULT 'GENERADO',
    created_at      TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Entidad unificada física/virtual
CREATE TABLE access_credentials (
    id              BIGSERIAL PRIMARY KEY,
    event_id        BIGINT NOT NULL REFERENCES events(id),
    type            VARCHAR(10) NOT NULL CHECK (type IN ('PHYSICAL','VIRTUAL')),
    public_code     VARCHAR(50) NOT NULL,          -- ej. NP26-001, solo visual/impresión
    token_hash      VARCHAR(255) NOT NULL UNIQUE,  -- hash del token que va en el QR
    batch_id        BIGINT REFERENCES qr_batches(id),      -- solo PHYSICAL
    ticket_id       BIGINT REFERENCES tickets(id),         -- se llena al asignar/generar
    status          VARCHAR(20) NOT NULL DEFAULT 'DISPONIBLE' CHECK (status IN
                    ('GENERADO','DISPONIBLE','ASIGNADO','ACTIVO','INVALIDADO','ANULADO')),
    created_at      TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX uq_credential_event_code ON access_credentials(event_id, public_code);
CREATE INDEX idx_credentials_event_status ON access_credentials(event_id, status);

CREATE TABLE credential_assignments (
    id                  BIGSERIAL PRIMARY KEY,
    credential_id       BIGINT NOT NULL REFERENCES access_credentials(id),
    ticket_id           BIGINT NOT NULL REFERENCES tickets(id),
    user_id             BIGINT NOT NULL REFERENCES users(id),
    assigned_by         BIGINT NOT NULL REFERENCES users(id),   -- supervisor
    previous_credential_id BIGINT REFERENCES access_credentials(id),
    reason              VARCHAR(255),                            -- ej. 'perdida', 'inicial'
    assigned_at         TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX idx_credential_assignments_ticket ON credential_assignments(ticket_id);

CREATE TABLE access_logs (
    id              BIGSERIAL PRIMARY KEY,
    event_id        BIGINT NOT NULL REFERENCES events(id),
    user_id         BIGINT NOT NULL REFERENCES users(id),
    credential_id   BIGINT REFERENCES access_credentials(id),
    supervisor_id   BIGINT NOT NULL REFERENCES users(id),
    action          VARCHAR(10) NOT NULL CHECK (action IN ('ENTRY','EXIT')),
    result          VARCHAR(15) NOT NULL CHECK (result IN ('AUTHORIZED','DENIED')),
    reason          VARCHAR(255),
    created_at      TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX idx_access_logs_event_created ON access_logs(event_id, created_at);
CREATE INDEX idx_access_logs_user ON access_logs(user_id, created_at);

CREATE TABLE event_attendee_state (
    event_id        BIGINT NOT NULL REFERENCES events(id),
    user_id         BIGINT NOT NULL REFERENCES users(id),
    presence_status VARCHAR(10) NOT NULL DEFAULT 'FUERA' CHECK (presence_status IN ('FUERA','DENTRO')),
    updated_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
    PRIMARY KEY (event_id, user_id)
);
-- Estado derivado/cache del último access_log; se actualiza en la misma transacción
-- que inserta el access_log, con SELECT ... FOR UPDATE sobre esta fila para evitar
-- doble entrada concurrente de la misma persona.

-- ============================================================
-- MÓDULO: BILLETERA
-- ============================================================

CREATE TABLE wallet_lots (
    id              BIGSERIAL PRIMARY KEY,
    user_id         BIGINT NOT NULL REFERENCES users(id),
    origin_event_id BIGINT REFERENCES events(id),
    original_amount NUMERIC(12,2) NOT NULL,
    remaining_amount NUMERIC(12,2) NOT NULL,
    expires_at      TIMESTAMPTZ,
    created_at      TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX idx_wallet_lots_user_expiry ON wallet_lots(user_id, expires_at);

CREATE TABLE wallet_transactions (
    id                      BIGSERIAL PRIMARY KEY,
    user_id                 BIGINT NOT NULL REFERENCES users(id),
    event_id                BIGINT REFERENCES events(id),
    type                    VARCHAR(20) NOT NULL CHECK (type IN
                            ('RECARGA','COMPRA','DEVOLUCION','REVERSION','AJUSTE','EXPIRACION')),
    amount                  NUMERIC(12,2) NOT NULL,     -- positivo o negativo según tipo
    operator_id             BIGINT REFERENCES users(id),
    related_transaction_id  BIGINT REFERENCES wallet_transactions(id), -- para reversiones
    reason                  VARCHAR(255),
    status                  VARCHAR(20) NOT NULL DEFAULT 'CONFIRMADA'
                            CHECK (status IN ('CONFIRMADA','REVERTIDA','AJUSTADA')),
    created_at              TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX idx_wallet_tx_user_created ON wallet_transactions(user_id, created_at);
CREATE INDEX idx_wallet_tx_event ON wallet_transactions(event_id);

CREATE TABLE transaction_allocations (
    id              BIGSERIAL PRIMARY KEY,
    transaction_id  BIGINT NOT NULL REFERENCES wallet_transactions(id),
    lot_id          BIGINT NOT NULL REFERENCES wallet_lots(id),
    amount          NUMERIC(12,2) NOT NULL
);

CREATE TABLE withdrawal_requests (
    id              BIGSERIAL PRIMARY KEY,
    user_id         BIGINT NOT NULL REFERENCES users(id),
    amount          NUMERIC(12,2) NOT NULL,
    method          VARCHAR(30) NOT NULL,
    status          VARCHAR(20) NOT NULL DEFAULT 'PENDIENTE' CHECK (status IN ('PENDIENTE','PROCESANDO','PROCESADO')),
    created_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
    processed_at    TIMESTAMPTZ
);

-- ============================================================
-- MÓDULO: NEGOCIOS / VENTAS
-- ============================================================

CREATE TABLE businesses (
    id              BIGSERIAL PRIMARY KEY,
    name            VARCHAR(255) NOT NULL,
    created_at      TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE business_memberships (
    id              BIGSERIAL PRIMARY KEY,
    business_id     BIGINT NOT NULL REFERENCES businesses(id),
    user_id         BIGINT NOT NULL REFERENCES users(id),
    role            VARCHAR(30) NOT NULL DEFAULT 'BUSINESS_USER',
    created_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
    UNIQUE(business_id, user_id)
);

CREATE TABLE event_businesses (
    id              BIGSERIAL PRIMARY KEY,
    event_id        BIGINT NOT NULL REFERENCES events(id),
    business_id     BIGINT NOT NULL REFERENCES businesses(id),
    UNIQUE(event_id, business_id)
);

CREATE TABLE stores (
    id              BIGSERIAL PRIMARY KEY,
    business_id     BIGINT NOT NULL REFERENCES businesses(id),
    name            VARCHAR(255) NOT NULL,
    created_at      TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE event_stores (
    id              BIGSERIAL PRIMARY KEY,
    event_id        BIGINT NOT NULL REFERENCES events(id),
    store_id        BIGINT NOT NULL REFERENCES stores(id),
    UNIQUE(event_id, store_id)
);

CREATE TABLE products (
    id              BIGSERIAL PRIMARY KEY,
    business_id     BIGINT NOT NULL REFERENCES businesses(id),
    name            VARCHAR(255) NOT NULL,
    base_price      NUMERIC(12,2) NOT NULL CHECK (base_price >= 0),
    description     TEXT,
    created_at      TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE store_products (
    id              BIGSERIAL PRIMARY KEY,
    store_id        BIGINT NOT NULL REFERENCES stores(id),
    product_id      BIGINT NOT NULL REFERENCES products(id),
    price_override  NUMERIC(12,2),
    is_available    BOOLEAN NOT NULL DEFAULT true,
    UNIQUE(store_id, product_id)
);

CREATE TABLE helper_assignments (
    id              BIGSERIAL PRIMARY KEY,
    user_id         BIGINT NOT NULL REFERENCES users(id),
    event_id        BIGINT NOT NULL REFERENCES events(id),
    store_id        BIGINT NOT NULL REFERENCES stores(id),
    status          VARCHAR(20) NOT NULL DEFAULT 'ACTIVA' CHECK (status IN ('ACTIVA','FINALIZADA')),
    start_date      TIMESTAMPTZ NOT NULL DEFAULT now(),
    end_date        TIMESTAMPTZ
);

CREATE TABLE sales (
    id              BIGSERIAL PRIMARY KEY,
    event_id        BIGINT NOT NULL REFERENCES events(id),
    store_id        BIGINT NOT NULL REFERENCES stores(id),
    helper_id       BIGINT NOT NULL REFERENCES users(id),
    buyer_user_id   BIGINT NOT NULL REFERENCES users(id),
    credential_id   BIGINT REFERENCES access_credentials(id),
    wallet_transaction_id BIGINT REFERENCES wallet_transactions(id),
    total           NUMERIC(12,2) NOT NULL,
    status          VARCHAR(20) NOT NULL DEFAULT 'CONFIRMADA',
    created_at      TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX idx_sales_event ON sales(event_id, created_at);
CREATE INDEX idx_sales_store ON sales(store_id);

CREATE TABLE sale_items (
    id                      BIGSERIAL PRIMARY KEY,
    sale_id                 BIGINT NOT NULL REFERENCES sales(id),
    product_id              BIGINT NOT NULL REFERENCES products(id),
    quantity                INTEGER NOT NULL CHECK (quantity > 0),
    unit_price_snapshot     NUMERIC(12,2) NOT NULL,
    subtotal                NUMERIC(12,2) NOT NULL
);

CREATE TABLE refunds (
    id                      BIGSERIAL PRIMARY KEY,
    event_id                BIGINT NOT NULL REFERENCES events(id),
    user_id                 BIGINT NOT NULL REFERENCES users(id),
    operator_id             BIGINT NOT NULL REFERENCES users(id),
    amount                  NUMERIC(12,2) NOT NULL,
    wallet_transaction_id   BIGINT NOT NULL REFERENCES wallet_transactions(id),
    created_at              TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- ============================================================
-- MÓDULO: NOTIFICACIONES
-- ============================================================

CREATE TABLE notifications (
    id              BIGSERIAL PRIMARY KEY,
    user_id         BIGINT NOT NULL REFERENCES users(id),
    event_id        BIGINT REFERENCES events(id),
    type            VARCHAR(50) NOT NULL,
    title           VARCHAR(255) NOT NULL,
    message         TEXT NOT NULL,
    read_at         TIMESTAMPTZ,
    created_at      TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX idx_notifications_user_unread ON notifications(user_id) WHERE read_at IS NULL;

-- ============================================================
-- MÓDULO: AUDITORÍA
-- ============================================================

CREATE TABLE audit_logs (
    id                      BIGSERIAL PRIMARY KEY,
    event_id                BIGINT REFERENCES events(id),
    actor_user_id           BIGINT NOT NULL REFERENCES users(id),
    actor_assignment_id     BIGINT REFERENCES event_assignments(id),
    action_type             VARCHAR(100) NOT NULL,
    entity_type             VARCHAR(100) NOT NULL,
    entity_id               BIGINT,
    result                  VARCHAR(20) NOT NULL,
    reason                  TEXT,
    metadata                JSONB,
    created_at              TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX idx_audit_event_created ON audit_logs(event_id, created_at);
CREATE INDEX idx_audit_actor_created ON audit_logs(actor_user_id, created_at);
CREATE INDEX idx_audit_entity ON audit_logs(entity_type, entity_id);

-- ===== 20260922010000_sprint1_identity =====
-- Sprint 1: autenticación propia, roles globales, recuperación y metadatos Cloudinary.
ALTER TABLE "users" ADD COLUMN IF NOT EXISTS "password_hash" VARCHAR(255);
ALTER TABLE "users" ADD COLUMN IF NOT EXISTS "global_role" VARCHAR(30) NOT NULL DEFAULT 'USER';
ALTER TABLE "users" ADD COLUMN IF NOT EXISTS "terms_accepted_at" TIMESTAMPTZ;
ALTER TABLE "users" ADD COLUMN IF NOT EXISTS "email_verified_at" TIMESTAMPTZ;
ALTER TABLE "users" ADD COLUMN IF NOT EXISTS "last_login_at" TIMESTAMPTZ;

ALTER TABLE "media_assets" ADD COLUMN IF NOT EXISTS "original_filename" VARCHAR(255);
ALTER TABLE "media_assets" ADD COLUMN IF NOT EXISTS "width" INTEGER;
ALTER TABLE "media_assets" ADD COLUMN IF NOT EXISTS "height" INTEGER;
ALTER TABLE "media_assets" ADD COLUMN IF NOT EXISTS "resource_type" VARCHAR(30) DEFAULT 'image';

CREATE TABLE IF NOT EXISTS "password_reset_tokens" (
  "id" BIGSERIAL PRIMARY KEY,
  "user_id" BIGINT NOT NULL REFERENCES "users"("id") ON DELETE CASCADE,
  "token_hash" VARCHAR(64) NOT NULL UNIQUE,
  "expires_at" TIMESTAMPTZ NOT NULL,
  "used_at" TIMESTAMPTZ,
  "created_at" TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS "idx_password_reset_user_expiry"
  ON "password_reset_tokens"("user_id", "expires_at");
CREATE UNIQUE INDEX IF NOT EXISTS "uq_users_email_lower" ON "users" (lower("email"));
CREATE INDEX IF NOT EXISTS "idx_event_assignments_user_active"
  ON "event_assignments"("user_id", "status", "end_date");

DO $$ BEGIN
  ALTER TABLE "users" ADD CONSTRAINT "chk_users_global_role"
    CHECK ("global_role" IN ('ADMIN','USER'));
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

-- ===== 20260922020000_seed_role_support =====
-- Compatibilidad documental: keycloak_id se conserva para no romper integraciones
-- heredadas. Las nuevas cuentas reciben un UUID generado por la aplicación.
COMMENT ON COLUMN "users"."keycloak_id" IS 'Identificador heredado; Sprint 1 usa autenticación NestJS y conserva compatibilidad.';
COMMENT ON COLUMN "users"."global_role" IS 'Rol global: ADMIN o USER. Los roles operativos viven en event_assignments.';

-- ===== 20260924010000_sprint2_ticket_sales =====
-- Incremento aditivo Sprint 2. Aplicar con prisma migrate deploy después de respaldo.
ALTER TABLE "events" ADD COLUMN IF NOT EXISTS "primary_color" VARCHAR(7);
ALTER TABLE "events" ADD COLUMN IF NOT EXISTS "accent_color" VARCHAR(7);
ALTER TABLE "events" ADD COLUMN IF NOT EXISTS "bank_qr_asset_id" BIGINT REFERENCES "media_assets"("id");
ALTER TABLE "events" ADD COLUMN IF NOT EXISTS "bank_instructions" TEXT;
ALTER TABLE "ticket_types" ADD COLUMN IF NOT EXISTS "quota" INTEGER;
ALTER TABLE "ticket_types" ADD COLUMN IF NOT EXISTS "sale_start_at" TIMESTAMPTZ;
ALTER TABLE "ticket_types" ADD COLUMN IF NOT EXISTS "sale_end_at" TIMESTAMPTZ;
ALTER TABLE "tickets" ADD COLUMN IF NOT EXISTS "beneficiary_name" VARCHAR(200);
ALTER TABLE "tickets" ADD COLUMN IF NOT EXISTS "unit_price_snapshot" NUMERIC(12,2);
ALTER TABLE "orders" ADD COLUMN IF NOT EXISTS "total_amount" NUMERIC(12,2) NOT NULL DEFAULT 0;
CREATE INDEX IF NOT EXISTS "idx_tickets_type_order" ON "tickets"("ticket_type_id", "order_id");
CREATE INDEX IF NOT EXISTS "idx_orders_capacity" ON "orders"("event_id", "status", "reservation_expires_at");
CREATE INDEX IF NOT EXISTS "idx_invitations_ticket_status" ON "invitations"("ticket_id", "status");

-- ===== 20261005010000_access_credentials_tokens =====
-- El token se cifra para poder reimprimir lotes y mostrar el QR virtual al beneficiario.
-- El hash sigue siendo la única clave usada para buscar una credencial escaneada.
ALTER TABLE access_credentials ADD COLUMN token_ciphertext TEXT;

-- Una entrada no puede tener dos credenciales operativas simultáneas.
CREATE UNIQUE INDEX uq_access_credentials_one_active_ticket
  ON access_credentials(ticket_id)
  WHERE ticket_id IS NOT NULL AND status IN ('ASIGNADO', 'ACTIVO');

-- ===== 20261013010000_sprint3_wallet_products =====
-- Sprint 3 S3-01..08: preserve the existing ledger and product records.
ALTER TABLE products ADD COLUMN IF NOT EXISTS is_active BOOLEAN NOT NULL DEFAULT true;
ALTER TABLE products ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ NOT NULL DEFAULT now();

-- A retry of a confirmed recharge must return its original result.
ALTER TABLE wallet_transactions ADD COLUMN IF NOT EXISTS operation_key VARCHAR(64);
CREATE UNIQUE INDEX IF NOT EXISTS wallet_transactions_operation_key_key ON wallet_transactions(operation_key);

-- An original recharge may have at most one inverse ledger entry.
CREATE UNIQUE INDEX IF NOT EXISTS uq_wallet_reversal_once
  ON wallet_transactions(related_transaction_id)
  WHERE type = 'REVERSION' AND related_transaction_id IS NOT NULL;

-- ===== 20261013020000_sprint3_reconcile_legacy_lots =====
-- A legacy purchase had an allocation but did not reduce remaining_amount.
-- Only untouched lots with recorded debits are reconciled; historical ledger
-- entries and allocations remain unchanged.
WITH debits AS (
  SELECT lot_id, SUM(amount) AS amount
  FROM transaction_allocations
  WHERE amount < 0
  GROUP BY lot_id
)
UPDATE wallet_lots AS lot
SET remaining_amount = lot.original_amount + debits.amount
FROM debits
WHERE lot.id = debits.lot_id
  AND lot.remaining_amount = lot.original_amount
  AND lot.original_amount + debits.amount >= 0;

-- ===== 20261015010000_event_ux_roles_support =====
BEGIN;

ALTER TABLE "events" ADD COLUMN "venue_name" VARCHAR(255), ADD COLUMN "address" VARCHAR(500), ADD COLUMN "latitude" DECIMAL(10,7), ADD COLUMN "longitude" DECIMAL(10,7);
ALTER TABLE "event_stores" ADD COLUMN "is_active" BOOLEAN NOT NULL DEFAULT true;

CREATE TABLE "support_tickets" (
    "id" BIGSERIAL PRIMARY KEY,
    "code" VARCHAR(20) NOT NULL UNIQUE,
    "user_id" BIGINT NOT NULL REFERENCES "users"("id"),
    "event_id" BIGINT REFERENCES "events"("id"),
    "category" VARCHAR(30) NOT NULL,
    "subject" VARCHAR(200) NOT NULL,
    "description" TEXT NOT NULL,
    "status" VARCHAR(20) NOT NULL DEFAULT 'OPEN',
    "admin_note" TEXT,
    "resolved_by" BIGINT REFERENCES "users"("id"),
    "resolved_at" TIMESTAMPTZ,
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT now(),
    "updated_at" TIMESTAMPTZ NOT NULL DEFAULT now(),
    CONSTRAINT "support_category_check" CHECK ("category" IN ('TICKET','WALLET','PAYMENT','ACCESS','PURCHASE','OTHER')),
    CONSTRAINT "support_status_check" CHECK ("status" IN ('OPEN','IN_REVIEW','RESOLVED','CLOSED'))
);
CREATE INDEX "idx_support_user_created" ON "support_tickets"("user_id", "created_at");
CREATE INDEX "idx_support_status_created" ON "support_tickets"("status", "created_at");

INSERT INTO "business_memberships" ("business_id", "user_id", "role")
SELECT DISTINCT store.business_id, helper.user_id, 'HELPER'
FROM "helper_assignments" AS helper JOIN "stores" AS store ON store.id = helper.store_id
ON CONFLICT ("business_id", "user_id") DO NOTHING;

INSERT INTO "store_products" ("store_id", "product_id", "is_available")
SELECT store.id, product.id, true FROM "stores" AS store JOIN "products" AS product ON product.business_id = store.business_id
ON CONFLICT ("store_id", "product_id") DO NOTHING;

INSERT INTO "event_assignments" ("user_id", "event_id", "role", "status")
SELECT DISTINCT membership.user_id, event_business.event_id, 'BUSINESS_USER', 'ACTIVA'
FROM "business_memberships" AS membership
JOIN "event_businesses" AS event_business ON event_business.business_id = membership.business_id
JOIN "users" AS account ON account.id = membership.user_id
WHERE membership.role = 'BUSINESS_USER' AND account.status = 'ACTIVE'
AND NOT EXISTS (
  SELECT 1 FROM "event_assignments" AS assignment
  WHERE assignment.user_id = membership.user_id AND assignment.event_id = event_business.event_id
    AND assignment.role = 'BUSINESS_USER' AND assignment.status = 'ACTIVA'
);

COMMIT;

-- ===== 20261026010000_sprint3_event_wallets_days_ops =====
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
-- 4. Invitaciones generales (entrada, personal QPass, ayudante)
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

-- ===== 20261103010000_final_operational_windows =====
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

-- ===== 20261103020000_cash_opening_float =====
-- Fondo inicial de caja. Migración ADITIVA.
-- Una mesa de devoluciones solo entrega efectivo: sin fondo inicial su "esperado" sería siempre negativo y el cierre
-- nunca cuadraría. Ahora: esperado = fondo inicial + efectivo recibido - efectivo entregado.
BEGIN;
ALTER TABLE "cash_sessions" ADD COLUMN IF NOT EXISTS "opening_float" NUMERIC(12,2) NOT NULL DEFAULT 0;
DO $$ BEGIN
  ALTER TABLE "cash_sessions" ADD CONSTRAINT "chk_cash_sessions_float" CHECK ("opening_float" >= 0);
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
COMMIT;
