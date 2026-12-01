-- S2-01: campos base requeridos para crear y actualizar eventos desde gestión.
ALTER TABLE "events" ADD COLUMN IF NOT EXISTS "primary_color" VARCHAR(7);
ALTER TABLE "events" ADD COLUMN IF NOT EXISTS "accent_color" VARCHAR(7);
ALTER TABLE "events" ADD COLUMN IF NOT EXISTS "bank_qr_asset_id" BIGINT REFERENCES "media_assets"("id");
ALTER TABLE "events" ADD COLUMN IF NOT EXISTS "bank_instructions" TEXT;
ALTER TABLE "ticket_types" ADD COLUMN IF NOT EXISTS "quota" INTEGER;
ALTER TABLE "ticket_types" ADD COLUMN IF NOT EXISTS "sale_start_at" TIMESTAMPTZ;
ALTER TABLE "ticket_types" ADD COLUMN IF NOT EXISTS "sale_end_at" TIMESTAMPTZ;
ALTER TABLE "orders" ADD COLUMN IF NOT EXISTS "total_amount" NUMERIC(12,2) NOT NULL DEFAULT 0;
ALTER TABLE "tickets" ADD COLUMN IF NOT EXISTS "unit_price_snapshot" NUMERIC(12,2);
CREATE INDEX IF NOT EXISTS "idx_orders_capacity" ON "orders"("event_id", "status", "reservation_expires_at");
ALTER TABLE "tickets" ADD COLUMN IF NOT EXISTS "beneficiary_name" VARCHAR(200);
