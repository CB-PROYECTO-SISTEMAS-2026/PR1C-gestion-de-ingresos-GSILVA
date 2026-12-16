# Cierre Sprint 2, S2-24 a S2-28

Fecha: 2026-10-06. Se trabajó sobre el monorepo existente, sin ZIP ni copia. No se tocó Railway: toda prueba que escribe datos se ejecutó en una PostgreSQL 18 local desechable (`127.0.0.1:55432`).

**Criterio de estado:** *Probado* = cubierto por prueba automática con PostgreSQL real **y** recorrido en navegador. *Probado (DB)* = prueba automática con PostgreSQL real. *Implementado, sin E2E* = código y pruebas unitarias, falta recorrido real. *Pendiente* = no hecho.

## Tareas

Las definiciones de S2-24 a S2-28 se tomaron del reporte de la parte 1: validación real de acceso, bloqueo de doble entrada, salida/reingreso, historial completo y cierre QA.

| Tarea | Antes | Implementado | Estado |
|---|---|---|---|
| S2-24 Validación de acceso por QR | Sin endpoints; `/supervisor/access` mostraba «Disponible próximamente». | `AccessControlModule`: verificación previa (ficha con foto, CI, entrada, credencial, presencia, último movimiento) y confirmación que revalida todo. Pantalla de puerta con escáner, ingreso manual, modos Entrada/Salida y actividad. | Probado |
| S2-25 Bloqueo de doble entrada y credenciales inválidas | Sin reglas. | Reglas puras en `access-rules.ts`; presencia en `event_attendee_state` con `INSERT … ON CONFLICT` + `SELECT … FOR UPDATE`; bloqueo de la credencial durante el registro. Rechazo de QR desconocido, de otro evento, invalidado, no asignado, entrada no aprobada, sin titular, cuenta inactiva y evento cerrado. | Probado (incluida concurrencia en DB) |
| S2-26 Salida y reingreso | Sin implementar. | ENTRADA solo desde FUERA, SALIDA solo desde DENTRO. La presencia es por persona y evento, así que sobrevive a una reposición de manilla. | Probado |
| S2-27 Historial y auditoría | `audit_logs` solo registraba aprobación de órdenes; asignación/reposición sin auditoría; pestaña Auditoría vacía. | `recordAudit` único, usado por acceso, manillas y órdenes. `access_logs` con resultado y motivo. `GET /management/events/:id/audit` con filtro por acción y paginación por cursor; pestañas Operaciones y Auditoría en el workspace. | Probado |
| S2-28 Integración y QA | Integración S2 omitida por falta de base local. | Suite nueva de 14 pruebas con PostgreSQL real, suite S2 previa ejecutada, pruebas web de la puerta, recorrido en navegador. | Probado; ver límites |

## Cambios relevantes

### Backend

- `src/access-control/`: `access-rules.ts` (reglas y mensajes), servicio, controlador y DTO.
- `src/audit/`: `recordAudit(tx, …)` y listado por evento (solo administración).
- `src/common/event-staff.ts`: `requireSupervisor` consulta la asignación vigente en la base, sin confiar en la sesión. Reemplaza la comprobación de manillas basada en el payload de sesión.
- `src/credentials/`: token compartido en `credential-token.ts`; asignación/reposición registran `QR_ASIGNADO`, `QR_REASIGNADO` y `QR_INVALIDADO` en la misma transacción. Nuevo `POST …/wristbands/invalidate` para invalidar sin reposición.
- `auth.service.ts`: el filtro de vigencia de asignaciones usaba `new Date()` evaluado al arrancar el proceso; ahora se evalúa en cada petición. `operatorContext` acepta la especialidad `AMBOS`.
- `users.service.ts`: la fotografía no puede cambiarse mientras el titular tiene un evento en curso o está DENTRO de uno.

**Migraciones:** ninguna. `access_logs`, `event_attendee_state`, `audit_logs` y el índice único de credencial activa por entrada ya existían.

### Endpoints

| Método | Ruta | Permiso |
|---|---|---|
| GET | `/api/access/events` | Eventos donde la sesión opera la puerta |
| POST | `/api/access/events/:eventId/verify` | Supervisor ACCESOS/AMBOS del evento o admin |
| POST | `/api/access/events/:eventId/movements` | Ídem; 409 con `code` si se rechaza |
| GET | `/api/access/events/:eventId/activity` | Ídem |
| GET | `/api/management/events/:eventId/audit` | Admin |
| POST | `/api/management/events/:eventId/wristbands/invalidate` | Supervisor MANILLAS/AMBOS del evento o admin |

Los rechazos de verificación responden 200 con `ok: false` para mostrarse como resultado de escaneo. Un QR de otro evento nunca devuelve datos de su titular.

### Frontend

- `pages/AccessControl.tsx`: pantalla de puerta en `/supervisor/access`.
- `components/QrScanner.tsx`: estados de cámara, detener/reintentar, mensajes de permiso denegado, sin cámara, contexto no seguro y cámara ocupada; una lectura por apertura.
- `components/AccessActivityPanel.tsx`, `components/EventAuditPanel.tsx`, `api/access.ts`.
- `pages/Credentials.tsx`: acción «Solo invalidar la actual».
- Menú: «Control de puerta» y «Asignar manillas» según cualquier asignación vigente; textos de dashboards que prometían funciones de Sprint 2 apuntan ahora a Sprint 3.
- Landing: ver la sección siguiente.

### Landing

- **Causa del parallax trabado:** había tres `ScrollTrigger` independientes con `scrub` de 0,7 a 0,9 y tarjetas con `backdrop-filter: blur` sobre capas que escalaban, lo que recalculaba el desenfoque en cada frame. Además, `.landing { overflow: hidden }` anulaba `position: sticky`, así que «Así funciona» nunca se fijaba.
- **Cambios:**
  - Una sola línea de tiempo del hero con `scrub: .35`.
  - Profundidad por puntero (`quickTo`, solo con `pointer: fine`).
  - `overflow-x: clip` en `.landing`.
  - Vidrio opaco en lugar de blur.
  - Historia con tarjeta que cambia por paso (`data-step`) y barra de progreso.
  - Nueva sección «La puerta, bajo control», que reproduce la pantalla real; se fija en escritorio y se reproduce al aparecer en móvil.
- **Accesibilidad:** `gsap.matchMedia` revierte las animaciones según el breakpoint y `prefers-reduced-motion`. Con movimiento reducido todo el contenido queda visible.

## Pruebas

| Comando | Resultado |
|---|---|
| `npm run lint` | Correcto (API y web) |
| `npm run build` | Correcto |
| `npm test` sin base | API: 37 pasan y 20 de integración se omiten. Web: 9 pasan. |
| `S2_TEST_DATABASE_URL=… npm run test:integration` (ejecutado como `jest --runInBand` completo) | 57/57 pasan, incluidas 14 de control de acceso y 6 de compra S2 con PostgreSQL real |

**Cobertura de la suite `access-control.integration.spec.ts`:**

- QR válido.
- QR inválido o desconocido.
- QR de otro evento sin filtrar datos del titular.
- Permisos: supervisor de otro evento, de manillas o sin rol.
- Credencial no asignada y entrada no aprobada.
- Entrada, doble entrada, salida, doble salida y reingreso.
- Dos escaneos simultáneos producen una sola entrada.
- Dos puestos compiten por el mismo QR disponible.
- Reposición: la anterior queda INVALIDADA, la nueva ACTIVA y la presencia se conserva.
- Invalidación sin reposición.
- QR virtual en la puerta.
- Auditoría con actor y asignación.
- Resumen de actividad leído con otro cliente Prisma.
- Sesión de supervisor `AMBOS`.

Se verificó que la suite detecta regresiones: al desactivar la regla de doble entrada fallan 4 pruebas.

**Recorrido en navegador** (API en 3100 y web en 5180 contra la base local, con las cuentas de `npm run seed`):

- Login como supervisor de accesos con redirección a `/supervisor/access`.
- Verificación con ficha y foto, confirmación de la entrada y rechazo de la doble entrada con su mensaje.
- Contadores e historial actualizados.
- Como administrador: pestaña Auditoría con los registros y sus actores.
- Reposición desde `/supervisor/wristbands`: QR de otro evento rechazado y QR válido aceptado.
- Por HTTP: la manilla anterior se rechaza como `CREDENCIAL_INVALIDADA`, la nueva registra la salida y el reingreso, el supervisor de manillas recibe 403 en la puerta y en otro evento, y una petición anónima recibe 401.
- La sesión se conserva al navegar a `/eventos`.
- Móvil de 375 px sin scroll horizontal.
- Sin errores de JavaScript; la consola solo muestra los 401/403/409 de las pruebas deliberadas.

### Cómo reproducir la integración (Windows, sin Docker)

Requiere PostgreSQL instalado. Se crea un clúster temporal, independiente de los servicios existentes:

```powershell
$pg = "C:\Program Files\PostgreSQL\18\bin"
& "$pg\initdb.exe" -D "$env:TEMP\uma-pg" -U postgres --auth=trust -E UTF8 --locale=C
& "$pg\pg_ctl.exe" -D "$env:TEMP\uma-pg" -o "-p 55432" -l "$env:TEMP\uma-pg.log" start
& "$pg\psql.exe" -h 127.0.0.1 -p 55432 -U postgres -c "create database s2_test;"
$env:DATABASE_URL = "postgresql://postgres@127.0.0.1:55432/s2_test"; npx prisma migrate deploy
$env:S2_TEST_DATABASE_URL = $env:DATABASE_URL; npm run test:integration
& "$pg\pg_ctl.exe" -D "$env:TEMP\uma-pg" stop
```

Nunca apuntes `S2_TEST_DATABASE_URL` a Railway.

## No probado y por qué

- **Cámara física:** el panel de navegador usado bloquea la cámara. Se verificó el mensaje de permiso denegado, pero la lectura real con `html5-qrcode` en un teléfono debe probarse con HTTPS o `localhost` en el dispositivo.
- **Cloudinary y Mailpit:** las suites usan dobles de almacenamiento y correo. El envío real de invitación y recuperación no se volvió a ejecutar en esta sesión.
- **Railway:** no se aplicó nada porque no hubo migración. El código nuevo funciona sobre el esquema ya desplegado.

## Riesgos pendientes

- `ThrottlerGuard` no está registrado globalmente, así que los `@Throttle` de login y registro no tienen efecto. Ya se había señalado y conviene corregirlo junto con las demás observaciones de seguridad.
- `.env.example` contiene credenciales reales y no hay `.gitignore`. Hay que rotarlas antes de versionar.
- La clave de cifrado de QR deriva de `AUTH_SECRET` y tiene un valor por defecto de desarrollo; en producción la API debería negarse a arrancar sin él.
- La presencia es por persona y evento. Si una persona tiene dos entradas para el mismo evento, solo puede estar DENTRO una vez, que es lo esperado para control físico.
- `Sprint2.tsx` sigue siendo grande (S2-03 parcial). Las piezas nuevas se crearon como componentes separados.

## Módulos de asistente por rol

`capabilitiesFor` (`apps/api/src/common/account-capabilities.ts`) es la única regla:

- **Cuenta operativa:** `ADMIN` global o una asignación vigente como `ORGANIZER`, `SUPERVISOR`, `RECARGADOR` o `REFUND_OPERATOR`.
- **Conservan los módulos:** el asistente, el usuario de negocio y el ayudante.

**Cómo se aplica:**

- **Sesión:** `/auth/me` expone `capabilities.attendeeModules`.
- **API:** `AttendeeModulesGuard` protege disponibilidad, compra, órdenes, comprobante, cancelación, reenvío, mis entradas, QR personal y reclamo de invitación. Las operaciones administrativas de pagos no llevan el guard.
- **Frontend:** `AttendeeRoute` redirige al panel del rol cuando se entra por URL directa. El sidebar y la barra móvil salen de una sola lista (`linksFor`). La navbar pública ofrece «Mi panel» y la ficha del evento no ofrece compra.

Mientras la asignación operativa esté vigente, la persona no ve entradas que haya comprado antes; al finalizar la asignación, recupera el acceso.

## Sprint 3

Recargas, billetera, consumo en tiendas, devoluciones y liquidación. El token de credencial y `requireSupervisor`/`recordAudit` quedan como base reutilizable. La pestaña Reportes del workspace sigue reservada.
