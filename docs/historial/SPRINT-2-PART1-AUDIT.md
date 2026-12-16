# Auditoría Sprint 2, S2-01 a S2-23

Fecha: 2026-10-05. Revisión de `prisma/schema.prisma`, migraciones, módulos Nest, DTO, guards, consultas React y pantallas. La base Railway respondió; se contaron 35 tablas en el respaldo lógico. Antes de cambiar el esquema había 3 credenciales y ninguna entrada con dos credenciales activas. El repositorio Git tiene su raíz en `C:\Users\SEBAS`; la revisión y los cambios se limitaron a esta carpeta. No había cambios versionados dentro del proyecto al empezar.

**Criterio:** «Implementada» significa que la UI usa una API con persistencia real; «sin E2E» indica que el recorrido completo con PostgreSQL, Cloudinary y cámara no se ejecutó en esta sesión. «Parcial» indica una función requerida que aún necesita diseño o código adicional. No se equipara una pantalla a una función terminada.

| Tarea | Estado inicial | Problema encontrado | Acción realizada | Estado final |
|---|---|---|---|---|
| S2-01 Crear eventos | Parcial, API/UI real | Editor no reemplazaba logo/banner; faltaba descripción editable | Vista previa, upload validado, FK y caché pública | Implementada; upload Cloudinary sin E2E |
| S2-02 Listado admin | Parcial, API/UI real | Modalidad ausente del listado | Se añadió `access_mode` en API y tarjeta | Implementada |
| S2-03 Workspace | Parcial | Pagos mezclados con entradas; componente existente grande | Se separó la pestaña Pagos y se añadió QRs/manillas en componente propio | Parcial: falta dividir el workspace existente |
| S2-04 Capacidad | API real | Prueba de concurrencia dependía de DB local no disponible | Se preservó el bloqueo de evento en reserva y se revisó el índice/flujo | Implementada; concurrencia sin E2E en esta sesión |
| S2-05 Tipos entrada | API/UI real | Sin defecto crítico detectado | Reutilizado y revisado; precio histórico en ticket | Implementada |
| S2-06 Organización | API/UI real | Sin defecto crítico detectado | Se mantuvo Organization separada de User | Implementada |
| S2-07 Personal | Parcial | Formulario admitía solo tres roles y no vinculaba negocio/tienda | Se ampliaron roles; negocio/ayudante crean membresía concreta y supervisor conserva especialidad | Implementada; Admin/User continúan como roles globales |
| S2-08 Negocios | API/UI real | Sin defecto crítico detectado | Se reutilizaron `event_businesses` y `event_stores` | Implementada |
| S2-09 Compra | API/UI real | Sin defecto crítico detectado | Se reutilizó `CheckoutModule`, sin duplicación | Implementada |
| S2-10 Terceros | API/UI real | Sin defecto crítico detectado | Buyer y beneficiary permanecen separados | Implementada |
| S2-11 Invitación | API real | Sin defecto crítico detectado | Se conservó invitación con token hash y reclamo sin contraseña automática | Implementada; envío Mailpit sin E2E |
| S2-12 Reserva | Parcial | El cupo se liberaba por consulta, pero la orden quedaba `ESPERANDO_PAGO` | Reconciliación periódica transaccional a `EXPIRADA` | Implementada; job sin E2E |
| S2-13 QR bancario | API/UI real | Sin defecto crítico detectado | Se preservó QR externo y revisión manual | Implementada |
| S2-14 Comprobante | API/UI real | Sin defecto crítico detectado | Se mantuvo Cloudinary privado y control de comprador | Implementada; upload sin E2E |
| S2-15 Revisión | Parcial | Segunda aprobación devolvía conflicto; no asignaba modalidad/credencial | Idempotencia, modalidad al aprobar, QR virtual transaccional | Implementada; aprobación DB sin E2E |
| S2-16 Mis entradas | Parcial | No mostraba banner ni credencial | Se añadió banner y QR virtual bajo petición del beneficiario | Implementada; visual con datos reales sin E2E |
| S2-17 Modalidad | Solo campo de evento | Ticket no recibía modalidad efectiva | Se fija `access_mode` al aprobar | Implementada; sin E2E |
| S2-18 Cutoff | Solo configuración | No cambiaba modalidad de entradas aprobadas tras límite | Aprobaciones posteriores reciben `VIRTUAL_QR` | Implementada; sin E2E |
| S2-19 Lotes físicos | Solo tablas | No existían endpoints ni tokens recuperables | Batch transaccional, códigos y tokens aleatorios hasheados/cifrados | Implementada; sin E2E |
| S2-20 PDF | Ausente | No se podía imprimir ni reimprimir | PDF A4 con QR a 20/25/30/personalizado y código humano | Implementada para lotes nuevos; PDF unitario verificado |
| S2-21 Asignación | Solo tablas y dashboard visual | Faltaba búsqueda, cámara y asignación | API autorizada, foto, scanner y transacción de asignación | Implementada en código; cámara/DB sin E2E |
| S2-22 Reposición | Solo tablas | Sin invalidación ni historial | Cambio atómico e historial en `credential_assignments` | Implementada en código; DB sin E2E |
| S2-23 QR virtual | Ausente | Aprobación no generaba credencial | Token opaco, hash, cifrado, lectura exclusiva del beneficiario | Implementada; criptografía probada, DB sin E2E |

## Corrección posterior, 2026-10-06

El primer uso real de aprobación reveló un defecto que la suite sin PostgreSQL no detectó: `events.access_mode` admite `PHYSICAL_WRISTBAND`/`VIRTUAL_QR`, pero `tickets.access_mode` solo admite `PHYSICAL`/`VIRTUAL`. La API escribía el valor del evento directamente en la entrada, por lo que PostgreSQL rechazaba la aprobación con `tickets_access_mode_check`. Se corrigió la conversión en la aprobación y todos los filtros de credenciales y búsqueda de manillas. La restricción existente era correcta; no se cambió la base.

La búsqueda de manillas ahora acepta supervisores con especialidad `AMBOS` y permite elegir evento desde la cuenta administradora. El evento existente en Railway está configurado como `VIRTUAL_QR`, pero conserva dos entradas `PHYSICAL` aprobadas y reclamadas. La modalidad de la entrada se respeta aunque cambie la modalidad prevista del evento: la búsqueda real encontró una de esas entradas sin exponer datos personales en el diagnóstico. La generación de lotes también admite estas entradas físicas anteriores.

Se verificó el servicio de creación de un evento físico con límite de manilla durante el evento mediante una transacción que terminó en rollback, sin agregar datos. Se quitó la restricción adicional que exigía límite anterior al inicio; el límite debe ser anterior al fin. Los errores particulares del formulario del usuario aún requieren el mensaje exacto de la interfaz si persisten.

Un segundo intento real de aprobación reveló que la transacción interactiva de Prisma se cerraba antes del registro de auditoría. La aprobación hacía una lectura y escritura por cada QR virtual, y no configuraba plazo; Prisma 6 usa 5 segundos por defecto. La emisión virtual ahora comprueba duplicados con una consulta y crea las credenciales del pedido en lote. La aprobación usa `timeout: 30_000` y `maxWait: 5_000`. Se recorrió toda la aprobación, incluida la auditoría, en Railway dentro de una transacción que se revirtió deliberadamente. La compra y sus entradas siguen pendientes, sin credenciales ni comprobante revisado.

## Hallazgos transversales

- `npm run dev` arrancaba Vite y Nest en paralelo. La nueva secuencia espera `GET /api/health`, que consulta PostgreSQL. El watcher Node con `ts-node` elimina el warning de `shell:true` observado en Nest CLI watch.
- La cookie `gi_session` ya era HttpOnly y el cliente ya enviaba `credentials: 'include'`. La navbar pública ignoraba `/auth/me`; ahora muestra la sesión y ofrece cierre real. Se añadieron las rutas `/eventos`, `/eventos/:id`, `/mi-cuenta` y `/mis-entradas` sin quitar las existentes.
- El hero existente ya tenía imagen, GSAP, sticky y escena QR. Se ajustó el orden, se añadieron capas visibles al entrar, se sustituyó el tween de `width`/`blur` por transformaciones y se simplificó el movimiento en pantallas pequeñas.
- Las tres credenciales anteriores a la migración tienen `token_ciphertext = NULL`: su hash no permite reconstruir el QR. Sus datos siguen intactos; la reimpresión de esas credenciales antiguas no está disponible.

## Evidencia y límites

- `prisma migrate status`: cinco migraciones aplicadas, esquema al día.
- `npm run build`, `npm run lint`, suites API y web: pasan. Tras la corrección se ejecutaron 34 pruebas aprobadas y 6 de integración omitidas. Las pruebas de credenciales cubren token, aislamiento de beneficiario, rechazo de evento ajeno, reposición y PDF; las pruebas web cubren creación física y búsqueda de manillas en un evento que ahora es virtual.
- `npm run dev`: frontend iniciado después de health; `GET /api/health` y `/api/public/events` devuelven 200; endpoints privados anónimos devuelven 401.
- `test/sprint2.integration.spec.ts` se omite porque no existe `S2_TEST_DATABASE_URL` local. Docker Desktop no está disponible; no se ejecutó la suite contra Railway para evitar poblarla con fixtures.
