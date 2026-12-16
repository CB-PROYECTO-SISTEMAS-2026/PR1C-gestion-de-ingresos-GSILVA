# Reporte Sprint 2, parte 1

Fecha: 2026-10-05. Se trabajó directamente sobre el monorepo React/Vite/Nest/Prisma existente; no se creó otro proyecto ni ZIP y no se hizo commit.

## Resumen y estado S2-01..S2-23

**22/23 tareas tienen flujo de código conectado a API y persistencia; 1/23 sigue parcial (S2-03).** Este conteo describe implementación, no aceptación final. La suite integral con PostgreSQL local fue omitida por falta de `S2_TEST_DATABASE_URL`, así que no se certifica un recorrido extremo a extremo de 23/23.

- **Implementadas en código:** S2-01 creación/edición; S2-02 listado; S2-04 capacidad; S2-05 tipos; S2-06 organizador; S2-07 personal; S2-08 negocios; S2-09 compra; S2-10 beneficiarios; S2-11 invitaciones; S2-12 reserva; S2-13 QR bancario; S2-14 comprobante; S2-15 aprobación/rechazo; S2-16 entradas; S2-17 modalidad; S2-18 cutoff; S2-19 lotes; S2-20 PDF; S2-21 asignación; S2-22 reposición; S2-23 QR virtual.
- **Parcial:** S2-03, porque el workspace heredado sigue concentrando demasiadas funciones en `Sprint2.tsx` aunque ya tiene las pestañas necesarias.
- **Pendiente de aceptación integral:** ejecutar la suite de PostgreSQL desechable y el flujo guiado con usuarios, Cloudinary, Mailpit y cámara. S2-24 a S2-28 siguen fuera de alcance: validación real de acceso, bloqueo de doble entrada, salida/reingreso, historial completo y cierre QA.

La tabla por tarea y estado inicial/final está en [SPRINT-2-PART1-AUDIT.md](SPRINT-2-PART1-AUDIT.md).

## Bugs corregidos

- El arranque paralelo provocaba solicitudes proxy antes de que Nest estuviera listo. `npm run dev` espera una consulta real a PostgreSQL desde `/api/health`; el watcher de Node evita el warning de `shell:true` de Nest CLI.
- La navbar pública no consultaba la sesión. Ahora muestra nombre, cuenta, entradas y cierre cuando `/auth/me` reconoce la cookie; la navegación pública no hace logout.
- El editor no admitía reemplazar logo/banner. Ahora muestra vista previa, sube la imagen, actualiza la FK y refresca consultas de administración y públicas. La API comprueba MIME, tamaño y firma de JPEG/PNG/WEBP.
- La aprobación duplicada ahora devuelve la orden aprobada sin crear otra credencial. Las reservas vencidas pasan a `EXPIRADA` y sus tickets pendientes a `CANCELADA` en una reconciliación periódica transaccional.
- La landing presenta eventos antes en el recorrido, introduce interfaces visibles desde el hero y evita animar ancho/desenfoque durante scroll. En móvil reduce el movimiento y conserva contenido visible con `prefers-reduced-motion`.

## Arquitectura, migración y dependencias

- Se reutilizó `CheckoutModule` y el esquema común `access_credentials`, `qr_batches` y `credential_assignments`. Ticket expresa derecho de asistencia; credencial expresa medio de acceso; el QR solo transporta un token opaco.
- Aprobación: dentro de la transacción de la orden se fija modalidad. Si el cutoff físico pasó, las nuevas aprobaciones reciben `VIRTUAL` en la entrada. El evento conserva `VIRTUAL_QR`/`PHYSICAL_WRISTBAND`; la entrada usa `VIRTUAL`/`PHYSICAL` según la restricción original de PostgreSQL. Para virtual se crea un token aleatorio, se guarda su hash y texto cifrado, y solo el beneficiario puede solicitarlo. Para manilla física el admin genera lote, el supervisor asigna o repone con bloqueo del evento e historial.
- `20261005010000_access_credentials_tokens` añadió una columna nullable y un índice parcial único. Se aplicó a Railway de desarrollo tras respaldo y preflight; detalle en [DATABASE-CHANGES-SPRINT2.md](DATABASE-CHANGES-SPRINT2.md).
- Paquetes añadidos: `qrcode` (MIT), `pdf-lib` (MIT), `html5-qrcode` (Apache-2.0), `@types/qrcode` (MIT). No se añadió servicio pago. El análisis `npm audit --omit=dev` reportó 17 avisos en dependencias de producción, principalmente del stack Nest existente; los paquetes QR/PDF/scanner no aparecieron como dependencias afectadas en ese reporte. No se aplicó una actualización mayor automática.

## Pruebas ejecutadas

- `npm run prisma:generate`: correcto.
- `npm run build`: API y web compilan. La carga diferida de rutas Sprint 2 separó los bundles y eliminó el aviso de chunk mayor a 500 kB observado inicialmente.
- `npm run lint`: API y web correctos.
- `npm run test` tras la corrección del 2026-10-06: 29 pruebas API y 5 web pasan; 6 pruebas de integración S2 con PostgreSQL quedan omitidas.

## Corrección tras uso real, 2026-10-06

- El error `tickets_access_mode_check` al aprobar se debió a usar valores de modalidad de evento en una columna de entrada con otro vocabulario. Se corrigió en API, credenciales y UI; una actualización de entrada en Railway se probó dentro de una transacción revertida. No se aprobó ninguna compra de prueba ni se modificó el esquema.
- La búsqueda de manillas se limitó a entradas `PHYSICAL` aprobadas y reclamadas. Se habilitó `AMBOS` y un selector de eventos para administración. Aunque el único evento actual de Railway figura como virtual, conserva dos entradas físicas válidas; la búsqueda real encontró una. La generación de lotes acepta esas entradas físicas anteriores.
- Se verificó la creación de un evento físico con su servicio real dentro de una transacción revertida. Se permitió fijar el límite de manilla durante el evento y se mejoraron los mensajes de validación del asistente.
- Los `ECONNREFUSED` del log se produjeron durante un reinicio de `node --watch` a las 00:03:12; Nest volvió a iniciar a las 00:03:21. El error de aprobación a las 00:04:10 fue distinto y correspondía a la restricción de datos.
- El arranque de desarrollo volvió a comprobarse: `/api/health` y `/api/public/events` respondieron 200 por Vite; una búsqueda anónima de manillas respondió 401.
- Un intento posterior de aprobar alcanzó el final de la transacción, pero Prisma la había cerrado antes de registrar la auditoría. Se reemplazaron las consultas por entrada de QR virtual por una inserción en lote y se fijó un plazo de 30 segundos para esta transacción. En Railway se ejecutó toda la aprobación hasta la auditoría y se forzó rollback para conservar intacta la compra real; quedó pendiente y sin credenciales nuevas.
- `npm run dev`: frontend inicia después del health, sin `ECONNREFUSED` ni warning de `shell:true` en el arranque observado. `/api/health` y `/api/public/events` respondieron 200 mediante proxy; `/auth/me`, `/tickets/1/credential` y listado de lotes respondieron 401 sin sesión.
- Capturas locales en un Chrome headless de 1440 px y emulación móvil real de 390 px: hero visible y sin overflow horizontal (`innerWidth=scrollWidth=390`). Se guardaron en `backups/`, ignorado por Git.

## Limitaciones conocidas

- Docker Desktop no estaba activo y no había PostgreSQL local. No se ejecutó la prueba de dos compradores simultáneos ni la prueba integral de QR/manilla contra una DB desechable. Tampoco se ejecutó un upload Cloudinary, correo Mailpit, login de demostración o cámara física.
- Tres credenciales anteriores carecen de `token_ciphertext`; su QR no puede recuperarse para reimpresión. Nuevos lotes y QR virtuales sí guardan ciphertext.
- La clave de cifrado se deriva de `AUTH_SECRET`. Su rotación exige re-cifrar credenciales emitidas.
- La duración predeterminada de reserva (30 minutos) sigue siendo provisional y configurable con `RESERVATION_MINUTES`.
- La política exacta de cambio de beneficiario, plazos de revisión y permisos para publicar/cancelar eventos requiere decisión de producto.
- La revisión automática bloqueó la eliminación de los perfiles temporales de Chrome creados para las capturas (`backups/chrome-desktop`, `backups/chrome-mobile`, `backups/chrome-cdp`, aproximadamente 204 MiB). Quedaron ignorados por Git; no contienen una sesión autenticada de la aplicación.

## Prueba manual reproducible

1. Instala dependencias, genera Prisma, aplica migraciones con respaldo previo y ejecuta `npm run dev`.
2. Abre `/`, revisa hero y movimiento en escritorio y móvil; activa reduced motion y comprueba que todo el contenido siga visible.
3. Abre `/eventos`, registra o inicia sesión y visita `/eventos/:id`, `/mi-cuenta` y `/mis-entradas`; comprueba la misma sesión y después cierra sesión.
4. Con admin, abre `/admin/events`, crea un evento, configura General/VIP y el QR bancario oficial. Cambia banner/logo en Configuración, guarda, refresca y revisa ficha pública.
5. Compra como usuario con beneficiarios propios/terceros; carga comprobante; aprueba desde Pagos con admin; confirma en Mis entradas la modalidad y el QR virtual cuando corresponda. Repite la aprobación y confirma que no aparece otra credencial.
6. En evento físico, genera lote en QRs y Manillas, descarga PDF y revisa código humano y medida. Entra como supervisor MANILLAS, busca al asistente, coteja foto/CI, escanea un QR disponible, asigna y después repón con otro. Confirma que el anterior queda invalidado.
7. Para ejecutar la suite de DB, crea una PostgreSQL local desechable, aplica las migraciones y define `S2_TEST_DATABASE_URL`; nunca apuntes ese test a Railway con datos reales.
