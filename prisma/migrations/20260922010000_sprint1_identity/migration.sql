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
