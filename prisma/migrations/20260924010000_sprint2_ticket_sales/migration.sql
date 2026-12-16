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
