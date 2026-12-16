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
