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
