-- Fondo inicial de caja. Migración ADITIVA.
-- Una mesa de devoluciones solo entrega efectivo: sin fondo inicial su "esperado" sería siempre negativo y el cierre
-- nunca cuadraría. Ahora: esperado = fondo inicial + efectivo recibido - efectivo entregado.
BEGIN;
ALTER TABLE "cash_sessions" ADD COLUMN IF NOT EXISTS "opening_float" NUMERIC(12,2) NOT NULL DEFAULT 0;
DO $$ BEGIN
  ALTER TABLE "cash_sessions" ADD CONSTRAINT "chk_cash_sessions_float" CHECK ("opening_float" >= 0);
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
COMMIT;
