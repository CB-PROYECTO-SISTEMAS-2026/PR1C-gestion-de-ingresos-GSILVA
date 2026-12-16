# Sprint 3, primera parte (S3-01 a S3-08)

Fecha: 2026-10-13. Se implementó el tramo solicitado de ocho tareas, equivalente a **8/28 ≈ 28,6 %** del plan de Sprint 3. El código se modificó directamente en este repositorio, sin ZIP ni commit. El estado detallado y las limitaciones de cada tarea están en `SPRINT-3-PART1-AUDIT.md`; las migraciones aplicadas en `DATABASE-CHANGES-SPRINT3.md`.

## Alcance

- **S3-01/02:** billetera lógica por usuario sobre `wallet_transactions` y `wallet_lots` existentes. El saldo se suma con `Prisma.Decimal`; no existe campo cache de saldo. Cada recarga crea movimiento, lote de origen y asignación contable en una transacción. `POINTS_PER_BOB = 1` centraliza la tasa. El vencimiento provisional del lote es fin del evento +30 días.
- **S3-03:** `/mi-billetera` muestra saldo e historial con paginación. Solo la sesión propietaria puede consultar `/wallet/me` y `/wallet/me/transactions`.
- **S3-04:** recargador escanea la credencial de acceso ya emitida. El backend vuelve a comprobar rol, asignación activa, evento, credencial, entrada, orden y cuenta. El resultado para el operador contiene solo nombre, evento, tipo de entrada y saldo. Botones Bs 50/100/200, importe manual, confirmación y clave de operación idempotente.
- **S3-05:** reversión durante 30 segundos comprobados por servidor. Se conserva la recarga y se añade `REVERSION` con importe inverso y vínculo al original. Se exige que el saldo y el lote sigan disponibles. La repetición devuelve la reversión existente; índice único SQL protege carreras.
- **S3-06:** administración busca cuenta dentro del workspace de evento y añade/resta con motivo obligatorio. Se registra movimiento, lote/asignación y `audit_logs` en una transacción. Los ajustes negativos nunca permiten saldo menor que cero.
- **S3-07:** usuario negocio lista, crea, edita y activa/desactiva productos con precio en puntos. El backend comprueba asignación del evento, participación del negocio y membresía. Imagen opcional se dejó sin integrar; no bloquea el catálogo.
- **S3-08:** negocio busca una cuenta activa, la asigna a una tienda de su evento, la mueve o desactiva. Mover finaliza la fila anterior y crea una nueva; el historial de tienda queda intacto. La cuenta operativa `HELPER` se crea o finaliza con la asignación.

## Endpoints nuevos

| Grupo | Rutas bajo `/api` |
|---|---|
| Billetera | `GET /wallet/me`, `GET /wallet/me/transactions?before=` |
| Recarga | `POST /recharges/events/:eventId/resolve`, `POST /recharges/events/:eventId`, `POST /recharges/events/:eventId/:transactionId/reverse` |
| Ajuste admin | `GET /management/events/:eventId/wallet/users?q=`, `GET /management/events/:eventId/wallet/users/:userId`, `POST /management/events/:eventId/wallet/users/:userId/adjust` |
| Negocio | `GET /business/events/:eventId/businesses`; `GET/POST /business/events/:eventId/businesses/:businessId/products`; `PATCH .../products/:productId` |
| Ayudantes | `GET/POST .../helpers`; `GET .../helper-candidates?q=`; `PATCH .../helpers/:assignmentId/move`; `DELETE .../helpers/:assignmentId` |

Todos están protegidos con cookie `gi_session`, y cada servicio vuelve a validar permisos en base de datos. Swagger los expone en `/api/docs` y `/api/docs-json`. Las rutas frontend son `/mi-billetera`, `/recharger`, `/business/products` y `/business/helpers`; el workspace admin incorpora la pestaña **Billeteras**.

## Verificación realizada

- `prisma generate` y `prisma migrate deploy`: correctos. Dos migraciones nuevas aplicadas; `prisma migrate status` indicó 7/7 al día. El dato heredado pasó de lote 500 a 485 con ledger 485; los 2 movimientos históricos y 3 productos siguen presentes.
- API build/lint y web build/lint: correctos. El lint web emitió inicialmente dos avisos de Fast Refresh por formateadores compartidos; se movieron a `api/format.ts` y se volvió a verificar.
- Suites API: 39 pruebas pasadas y 6 pruebas de integración Sprint 2 omitidas por falta de base local desechable en la corrida completa; después se añadieron tres casos y las suites específicas pasaron con 9/9 (billetera) y 3/3 (negocio). Se probaron saldo inicial, recarga, dos recargas concurrentes sobre repositorio simulado, reintento, permisos, evento ajeno, QR invalidado durante confirmación, importes inválidos, reversión, plazo, lote consumido, ajustes, producto ajeno, traslado y desactivación de ayudante.
- Suite web: 5 pruebas pasadas. La app de desarrollo inició Nest y Vite; `GET /api/health` y `/api/public/events` respondieron 200. Wallet, recarga, ajuste y negocio respondieron 401 anónimos. Las rutas frontend nuevas sirvieron HTML 200. Swagger registró 59 rutas, incluidas 5 de wallet, 3 de recarga y 8 de negocio.
- Lecturas reales sin cambios en Railway: `WalletService` devolvió 485 puntos y 2 movimientos para la billetera heredada; `BusinessService` encontró 1 negocio, 2 tiendas, 3 productos y 1 fila de ayudante para una asignación activa existente.

## Corrección posterior

La revisión del 13/10/2026 corrigió una cuenta de prueba que tenía asignación `BUSINESS_USER` pero ninguna membresía en el negocio del evento. Se añadió esa membresía para `business@uma.dev` en el único negocio de Neon Pulse y el seed ahora la crea de forma idempotente cuando el evento tiene exactamente un negocio. La API autenticada confirmó un negocio y respuestas 200 para productos y ayudantes. Se eliminó el texto obsoleto de recargas/negocio del dashboard y una prueba de ruta comprueba que `/recharger` abre el formulario real.

En la carpeta `Proyecto_Gestion_Ingresos (1)/Proyecto_Gestion_Ingresos` se integraron estos módulos conservando el control de accesos y manillas existente. Recargador elige explícitamente uno de sus eventos asignados antes de escanear; la API valida la asignación activa para el evento elegido, aunque el contexto de sesión sea otro. La billetera propia respeta la capacidad `attendeeModules` de esta versión; administración ajusta saldos desde el workspace de evento. Las pruebas de integración del selector y de autorización pasaron.

## Prueba manual pendiente

Con una PostgreSQL desechable y credenciales de prueba: abrir billetera de usuario (0), recargar 100 con el mismo QR de entrada desde Recargador, comprobar saldo/historial (100), recargar 50 y revertir antes de 30 s (sigue 100), hacer ajuste admin +20 (120), crear y editar producto, asignar ayudante y moverlo entre dos tiendas. Verificar cámara física y tiempos de red. **No verificado E2E en esta sesión**; no se crearon transacciones de prueba en Railway.

## Decisiones y pendientes

- La expiración automática de lotes queda para S3-15. El consumo de ventas y devoluciones usa `WALLET_CONSUMPTION_POLICY=GLOBAL` por defecto, configurable a `SAME_EVENT`; cada lote conserva `origin_event_id`.
- El retiro postevento queda pendiente para S3-17. Ventas y devoluciones se añadieron en la siguiente etapa, descrita abajo.
- Una prueba concurrente sobre PostgreSQL real sigue pendiente; la prueba actual comprueba la secuencia del servicio con transacciones simuladas, y el código utiliza `SELECT users ... FOR UPDATE` en mutaciones.
- El Sprint 2 aún tiene S2-24..S2-28 y cierre QA pendientes. Revisión concreta en `SPRINT-2-REMAINING-REVIEW.md`.

## Actualización 2026-10-14: S3-09 a S3-14 y cuatro correcciones QA

El ayudante dispone de catálogo por tienda, carrito y cobro con el QR de acceso; la API recalcula precios, bloquea la fila de usuario, comprueba saldo/lotes, y registra `COMPRA`, venta, partidas y allocations en una transacción idempotente. Negocio ve historial sin datos personales del comprador y métricas por tienda, producto y ayudante. El operador de devoluciones escoge evento, ve foto/saldo, registra entrega presencial con `DEVOLUCION` y puede crear una `REVERSION` dentro de 30 segundos restaurando los mismos lotes. Las consultas de métricas se verificaron con lectura real en Railway; no se crearon ventas ni devoluciones de prueba allí.

QA-03 permite lotes QR parciales de hasta 500 con pendientes visibles; QA-05 consume el token de reset mediante `updateMany` condicional dentro de transacción; QA-06 registra `ThrottlerGuard` y devuelve 429 al superar los umbrales; QA-08 muestra la modalidad efectiva antes de reservar. No se requirieron migraciones adicionales: las tablas de ventas, devoluciones y allocations ya existían. La prueba concurrente de reset sobre PostgreSQL descartable está preparada en `test/password-reset.integration.spec.ts` y se omite sin `S3_TEST_DATABASE_URL`.
