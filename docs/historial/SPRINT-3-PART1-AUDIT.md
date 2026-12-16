# Auditoría Sprint 3, S3-01 a S3-08

Fecha: 2026-10-13. Rama `feature/sprint2-80`. Se conservaron todos los cambios sin commit de Sprint 2. El repositorio ya tenía `wallet_transactions`, `wallet_lots`, `transaction_allocations`, `products`, `stores`, `event_stores`, `business_memberships`, `event_assignments`, `helper_assignments` y `access_credentials`. No se creó una tabla `wallets`: el `user_id` de movimientos y lotes identifica una única billetera lógica por persona y evita duplicar el saldo.

| Tarea | Estado inicial | Código existente | Problema | Cambio realizado | Estado final |
|---|---|---|---|---|---|
| S3-01 Billetera y ledger | Tablas sin API | Movimientos `NUMERIC(12,2)` con signo | Sin lectura ni mutaciones seguras | Servicio de ledger, saldo por suma y bloqueo de fila de usuario | Implementada en código; concurrencia PostgreSQL sin E2E |
| S3-02 Lotes por origen | Tabla sin uso operativo | `wallet_lots.origin_event_id`, `expires_at` | Recarga no creaba lote; lote heredado discrepaba | Lote por recarga, vencimiento provisional fin+30 días y reconciliación acotada | Implementada; política de gasto entre eventos pendiente |
| S3-03 Saldo e historial | Ausente | Auth cookie y TanStack Query | No había API ni pantalla | API propia, pantalla `/mi-billetera` y paginación por cursor | Implementada en código; visual con datos reales sin E2E |
| S3-04 Recarga QR | Ausente | `access_credentials`, `QrScanner` | Sin validación de rol/evento/entrada | Resolución mínima y recarga atómica con clave idempotente | Implementada en código; cámara/DB sin E2E |
| S3-05 Reversión | Ausente | Relación `related_transaction_id` | Sin plazo ni control de lote | Inverso en ledger, 30 s en servidor, saldo/lote y unicidad SQL | Implementada en código; concurrencia DB sin E2E |
| S3-06 Ajuste | Ausente | `audit_logs` | Sin permiso ni motivo | Admin por evento, búsqueda, ajuste firmado, lotes y auditoría | Implementada en código; DB sin E2E |
| S3-07 Productos | Tabla sin API | `products`, `business_memberships` | Faltaban estado activo, edición y propiedad | Campos aditivos, API y UI de negocio con validación de membresía | Implementada en código; DB sin E2E |
| S3-08 Ayudantes | Solo alta parcial por admin | `helper_assignments`, `event_stores` | Negocio no podía asignar/mover/desactivar | API y UI; mover cierra fila anterior y crea otra | Implementada en código; DB sin E2E |

## Hallazgos y límites

- Antes de migrar había 2 movimientos, 1 lote, 3 productos y 1 asignación de ayudante; no había ayudantes activos duplicados por usuario/evento. Una compra heredada de −15 ya tenía asignación de lote, pero `remaining_amount` no había bajado de 500. La migración de reconciliación corrigió únicamente lotes intactos con débitos asignados. Después, ledger y lotes suman 485 puntos. No se borraron movimientos ni lotes.
- El esquema existente usa tipos contables en español: `RECARGA`, `COMPRA`, `DEVOLUCION`, `REVERSION`, `AJUSTE`, `EXPIRACION`. La UI los traduce a etiquetas de lectura. `POINTS_PER_BOB = 1` está centralizado.
- La recarga exige asignación `RECARGADOR` activa en base, credencial activa del mismo evento, entrada aprobada/válida y beneficiario activo. La transacción bloquea credencial y entrada antes de validarlas de nuevo, y bloquea la fila del usuario para serializar su saldo. Devuelve nombre, evento, tipo de entrada y saldo; no devuelve CI, correo ni foto.
- La reversión solo puede hacerla el operador de la recarga en el mismo evento. Si el saldo global o el lote de esa recarga ya fue consumido, se rechaza. La segunda petición devuelve el inverso existente.
- Los endpoints de negocio exigen asignación `BUSINESS_USER` activa, participación del negocio en el evento y membresía. Los ayudantes se identifican como cuentas existentes activas; las filas finalizadas permanecen para preservar historial.
- El saldo deriva del ledger; no existe un `users.balance` ni caché. La expiración automática y la política global/restringida de consumo quedan para fases posteriores, sin fijar una decisión irreversible.
- No se ejecutó un recorrido completo con login, cámara, Cloudinary ni PostgreSQL desechable. La prueba de concurrencia nueva usa un repositorio simulado serializado, no demuestra bloqueo real en PostgreSQL.
