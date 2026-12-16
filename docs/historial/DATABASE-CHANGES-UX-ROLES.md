# Cambios de base de datos: UX, roles y soporte

Fecha: 15 de octubre de 2026. Migración aditiva: `prisma/migrations/20261015010000_event_ux_roles_support/migration.sql`. Se aplicó a la base Railway configurada en el `.env` de este proyecto; `prisma migrate status` confirmó 8 migraciones al día. No modifica migraciones anteriores ni elimina usuarios, eventos, pagos, entradas, credenciales, saldos, ventas o negocios.

## Esquema

- `events`: `venue_name VARCHAR(255)`, `address VARCHAR(500)`, `latitude DECIMAL(10,7)` y `longitude DECIMAL(10,7)`, todos opcionales. `location` existente se conserva para compatibilidad. La API valida rangos y exige el par de coordenadas.
- `event_stores`: `is_active BOOLEAN NOT NULL DEFAULT true`. La activación es por evento; la tienda y sus ventas históricas permanecen.
- `support_tickets`: nueva tabla con `id` autoincremental, `code` único `SUP-000001`, usuario solicitante, evento opcional, categoría, asunto, descripción, estado, nota de administración, usuario y fecha de resolución, y fechas de creación/actualización. FK a `users` y `events`; índices por usuario/fecha y estado/fecha. CHECK para categorías `TICKET`, `WALLET`, `PAYMENT`, `ACCESS`, `PURCHASE`, `OTHER` y estados `OPEN`, `IN_REVIEW`, `RESOLVED`, `CLOSED`.
- `store_products` existente controla disponibilidad por tienda. La migración agrega, sin sobrescribir, relaciones faltantes de productos existentes a tiendas de su mismo negocio para preservar el comportamiento anterior. Las nuevas ventas respetan `is_available` y la tienda activa.
- La migración vincula ayudantes ya asignados históricamente a su negocio en `business_memberships` sin sobrescribir membresías existentes. El negocio solo puede asignar ayudantes que ya tengan esa membresía y un rol HELPER activo.
- La migración crea asignaciones `BUSINESS_USER` faltantes para miembros activos de negocios ya vinculados a eventos. Así pueden preparar eventos futuros sin esperar a la fecha de inicio.

## Aplicación y comprobación

1. Revisar `DATABASE_URL` del entorno de destino sin imprimir credenciales.
2. Ejecutar `npm run prisma:generate` y `npx prisma migrate deploy` desde la raíz del proyecto una vez respaldada la base de destino.
3. Confirmar con `npx prisma migrate status` y hacer una consulta funcional de lectura a eventos y soporte.

La verificación de lectura tras la migración encontró eventos consultables, la tabla `support_tickets` vacía y las relaciones de tiendas/productos/membresías accesibles. La suite de integración PostgreSQL requiere `S3_TEST_DATABASE_URL` aislada; no debe generar fixtures en Railway. No existe limpieza automática.
