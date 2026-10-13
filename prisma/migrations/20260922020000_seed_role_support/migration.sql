-- Compatibilidad documental: keycloak_id se conserva para no romper integraciones
-- heredadas. Las nuevas cuentas reciben un UUID generado por la aplicación.
COMMENT ON COLUMN "users"."keycloak_id" IS 'Identificador heredado; Sprint 1 usa autenticación NestJS y conserva compatibilidad.';
COMMENT ON COLUMN "users"."global_role" IS 'Rol global: ADMIN o USER. Los roles operativos viven en event_assignments.';
