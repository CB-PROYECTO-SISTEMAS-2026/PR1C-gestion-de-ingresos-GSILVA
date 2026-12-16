# Gestión de Ingresos — UMA

> **Documento histórico.** Conserva lo que se escribió en cada sprint. El sistema se llamaba entonces «UMA · Gestión de Ingresos»; hoy se llama **QPass**. Para instalar y usar la versión entregada: [README](../../README.md) y [Manual técnico](../Manual_Tecnico_QPass.pdf).

Monorepo funcional con React + Vite, NestJS, Prisma, PostgreSQL Railway, Cloudinary, Mailpit, TanStack Query y GSAP. El producto implementa identidad, perfiles, roles/asignaciones por evento, eventos públicos y la base visual de UMA sin simuladores de roles ni datos de producto hardcodeados.

## Versión de presentación (diciembre 2026)

**Para presentar: [docs/DEMO-PRESENTACION.md](../DEMO-PRESENTACION.md)** (cuentas, guion y cómo regenerar los datos con `npm run demo:reset`).

- **Datos de demostración realistas**: 8 eventos (en curso, programados, finalizados y cancelado), 111 personas con foto, pagos, manillas, puerta, recargas, ventas, stock, cajas, liquidaciones, soporte y auditoría. Fechas relativas al día en que se ejecuta.
- **Imágenes reales en Cloudinary** (`gestion-ingresos/demo/`): fotos de eventos y personas, logos, QR de cobro y comprobantes. Se eliminaron las imágenes de prueba sin uso (`npm run media:clean`).
- **Portada nueva**: hero con foto real, parallax por capas y partículas, cinta animada, cifras reales (`GET /api/public/events/stats`), carrusel horizontal de eventos, historia con teléfono, galería con parallax, demo de puerta en bucle.
- **Toda la app**: tipografía Plus Jakarta Sans + Inter, fondo con profundidad, entradas animadas, tarjetas de evento alineadas, horas en 24 h.
- **Administración**: cada opción del menú es una página real — *Pagos de entradas* (todos los eventos, revisión con comprobante), *Negocios asociados*, *Reportes* comparativos con CSV, *Personal UMA* con el equipo asignado. Se quitó la entrada «Configuración» del menú (vive en cada evento).
- **Crear evento**: asistente guiado con explicación por paso, errores junto a cada campo, vista previa en vivo, paletas de color, imágenes con vista previa, ubicación por **enlace de Google Maps** (incluye enlaces cortos `maps.app.goo.gl`, resueltos en `POST /api/management/maps/resolve`).
- **Validaciones nuevas en el servidor**: un evento nuevo (o una fecha que se mueve) no puede quedar en el pasado; el límite de manillas tampoco; la venta de una entrada no puede terminar después del evento; un evento no dura más de 45 días; una jornada nueva no puede estar en el pasado.
- **Caja**: arqueo por billetes y monedas con diferencia calculada al instante; el detalle muestra recargas, reversiones, devoluciones y liquidaciones del turno.
- **Asistente**: «Mis entradas» separa vigentes del historial y no ofrece QR de eventos finalizados o cancelados; compra con pasos claros y comprobante con vista previa.

## EJECUTAR EN 10 MINUTOS

### 1. Requisitos

- Node.js LTS 20 o 22 (no hace falta instalar React manualmente).
- npm.
- Docker Desktop, solo para Mailpit.
- Una PostgreSQL compatible (Railway en desarrollo).
- Credenciales Cloudinary.

### 2. Instalar

```bash
npm install
cp .env.example .env
```

Completa `.env` con `DATABASE_URL`, `AUTH_SECRET` y Cloudinary. Usa un `AUTH_SECRET` largo y aleatorio. Nunca subas `.env` al repositorio.

### 3. Prisma y base existente

En la base Railway heredada, marca el baseline una sola vez y aplica Sprint 1:

```bash
npm run prisma:generate
npx prisma migrate resolve --applied 20260922000000_baseline
npx prisma migrate deploy
```

No ejecutes `migrate reset` ni `db push --force-reset`. Para una base vacía, `npx prisma migrate deploy` crea el baseline completo y luego las extensiones de Sprint 1.

### 4. Mailpit

```bash
docker compose up -d mailpit
```

### 5. Backend y frontend

```bash
npm run dev
```

| Servicio | URL |
|---|---|
| Frontend | http://localhost:5173 |
| Backend | http://localhost:3000/api |
| Swagger | http://localhost:3000/api/docs |
| Mailpit | http://localhost:8025 |

## Comandos

```bash
npm run dev
npm run build
npm run test
npm run lint
npm run prisma:generate
npm run prisma:studio
npm run seed
```

## Funcionalidad implementada

- Landing cinematográfica multicapa con parallax, image expansion, sticky storytelling, escena QR, GSAP/ScrollTrigger, responsive y reduced motion.
- Eventos públicos y detalle consumidos desde PostgreSQL mediante API/TanStack Query.
- Registro real multipart con foto obligatoria Cloudinary, validaciones y Argon2id.
- Login, cookie HttpOnly, `/auth/me`, logout y guards de backend/frontend.
- Recuperación con token aleatorio, hash SHA-256, expiración, un solo uso y correo Mailpit.
- Cuenta global separada de rol y asignación; selector cuando hay varias asignaciones activas.
- Dashboard admin y homes para usuario, organizador, supervisores, recargador, negocio, ayudante y devoluciones.
- Perfil editable y reemplazo seguro de foto.
- Swagger en `/api/docs`.

## Problemas frecuentes

- **`DATABASE_URL` / Railway:** usa la URL pública completa y confirma que la red permite conexiones TCP al host y puerto. `EAI_AGAIN` indica DNS/red, no una migración fallida.
- **Prisma generate:** ejecuta `npm run prisma:generate` después de instalar o modificar `schema.prisma`.
- **Baseline:** en Railway existente marca solamente `20260922000000_baseline` como aplicado; no marques la migración de Sprint 1 si aún no se ejecutó.
- **Cloudinary:** las tres variables son obligatorias. La API acepta JPEG/PNG/WEBP de hasta 5 MB.
- **Mailpit:** comprueba Docker y que 1025/8025 estén libres.
- **CORS/cookies:** `CLIENT_URL` debe coincidir exactamente con el frontend. En producción usa HTTPS; la cookie se vuelve `Secure`.
- **Puertos:** cambia `API_PORT`; para Vite usa `npm run dev -w @gestion/web -- --port 5174`.
- **Node:** evita versiones antiguas; usa Node LTS.

## Documentación

- [Arquitectura](ARCHITECTURE-SPRINT1.md)
- [Cambios de base](DATABASE-CHANGES-SPRINT1.md)
- [Aceptación](SPRINT-1-ACCEPTANCE.md)
- [Usuarios de prueba](../DEMO-PRESENTACION.md)
- [Cloudinary](../CLOUDINARY.md)
- [Mailpit](../MAILPIT.md)

## Sprint 2, parte 1 (S2-01 a S2-16)

Este repositorio ahora incluye creación y gestión de eventos por evento, aforo transaccional, tipos de entrada, organizadores, personal, negocios/tiendas, compra con beneficiarios individuales, invitaciones, pago externo mediante QR bancario configurado, comprobantes, revisión manual, Mis compras y Mis entradas. La landing conserva GSAP y su recorrido se acortó para eliminar tramos vacíos. La página de administración está en `/admin/events` y el checkout en `/events/:id/checkout`.

La migración aditiva `20260924010000_sprint2_ticket_sales` se aplicó a la Railway de desarrollo el 25 de septiembre de 2026. Antes se creó un respaldo `pg_dump` formato custom en `%TEMP%\gestion-ingresos-s2-backup\pre-sprint2.dump` y se verificó su catálogo con `pg_restore --list`. El respaldo contiene datos personales: mantenlo fuera de Git y restringe su acceso. Para otra base, comprueba `npx prisma migrate status`, respáldala y usa `npx prisma migrate deploy`. No uses reset ni db push destructivo.

En PowerShell, los comandos ejecutables son:

```powershell
npm.cmd install
npm.cmd run prisma:generate
npx.cmd prisma migrate status
npx.cmd prisma migrate deploy
docker compose up -d mailpit
npm.cmd run dev
```

Configura en `.env` las variables previas de Sprint 1 y, si se necesita otro plazo, `RESERVATION_MINUTES`. El valor predeterminado de **30 minutos es provisional** y necesita confirmación del Product Owner. Cada evento necesita el QR bancario oficial de UMA en Configuración antes de admitir reservas. No se genera un QR de pago ficticio ni se confirma un pago por subir el comprobante.

Para comprobar compilación y pruebas:

```powershell
npm.cmd run build
npm.cmd run lint
npm.cmd run test
```

La prueba de integración de Sprint 2 usa una PostgreSQL 18 **local y desechable**, nunca Railway. Tras aplicar las migraciones en ella, configura `DATABASE_URL` y `S2_TEST_DATABASE_URL` con su URL local y ejecuta `npm.cmd run test -w @gestion/api -- --runTestsByPath test/sprint2.integration.spec.ts`. Comprueba concurrencia del último cupo, rechazo, aprobación única, entradas individuales, invitación, precio histórico y aislamiento de eventos. Si `S2_TEST_DATABASE_URL` falta, esta suite se omite durante `npm.cmd run test`.

Reglas pendientes de producto: duración definitiva de reserva, si se permite cambiar beneficiario tras compra, plazos de revisión/reembolso para pagos rechazados y quién publica/cancela eventos. La reserva sin comprobante pasa a `EXPIRADA` y libera cupo; con comprobante enviado a tiempo conserva el cupo hasta revisión; el rechazo lo libera. Los enlaces de invitación vencen en 30 días y pueden reenviarse.

## Sprint 2, S2-17 a S2-23

La API implementa modalidad efectiva por ticket y cutoff físico, lotes de QR opacos, PDF imprimible, asignación/reposición de manillas y QR virtual del beneficiario. Se reutilizan `access_credentials`, `qr_batches` y `credential_assignments`; la migración aditiva `20261005010000_access_credentials_tokens` ya fue aplicada a Railway de desarrollo tras respaldo. Consulta [auditoría](SPRINT-2-PART1-AUDIT.md), [reporte](SPRINT-2-PART1-REPORT.md) y [cambios de base](DATABASE-CHANGES-SPRINT2.md) antes de aplicarla a otra base.

`npm run dev` inicia Nest, espera `GET /api/health` con PostgreSQL disponible y luego inicia Vite. Si la base o la API no responden, muestra el error en vez de abrir una web con proxy roto. El puerto proxy sigue `API_PORT`. En Windows el watcher usa Node + `ts-node` sin `shell:true`.

Rutas nuevas: `/eventos`, `/eventos/:id`, `/mi-cuenta`, `/mis-entradas` y `/supervisor/wristbands`; las rutas inglesas existentes siguen operativas. En el workspace admin, **Pagos** revisa comprobantes y **QRs y Manillas** crea lotes/PDF. El QR bancario es externo y requiere comprobación manual.

Estado: 22/23 tareas tienen implementación conectada; S2-03 sigue parcial por la concentración de funciones en el workspace heredado. La suite integral con PostgreSQL local no pudo ejecutarse en esta sesión porque Docker Desktop no estaba disponible. No se afirma aceptación extremo a extremo de los flujos nuevos; consulta los pasos manuales del reporte. S2-24 a S2-28 (validación de acceso, reingreso, historial y cierre QA) siguen pendientes.

## Sprint 3 (≈ 90 %)

Billetera independiente por evento con vencimiento automático de puntos, eventos multidía (jornadas, entradas por día y Full Pass, aforo y presencia por jornada), invitaciones por correo (entradas a terceros, personal UMA y ayudantes), CI obligatorio y normalizado, foto con detección local de rostro (sin biometría), inventario por tienda, cierre de caja, liquidación de negocios con comprobante PDF, reportes y auditoría, y rediseño completo de la interfaz.

- Migración aditiva `20261026010000_sprint3_event_wallets_days_ops`: **aplicada solo en bases locales**; pendiente en Railway (ver [cambios de base](DATABASE-CHANGES-SPRINT3.md)).
- Escenario de demostración: `npm run demo:reset` (vacía y recrea la base local; ver [guía de presentación](../DEMO-PRESENTACION.md)).
- Pruebas de integración: definir `S3_TEST_DATABASE_URL` (y `S2_TEST_DATABASE_URL`) hacia una base PostgreSQL **desechable**, distinta de `DATABASE_URL`. Sin ellas, esas suites se omiten.
- Correo real: `MAIL_PROVIDER` + credenciales SMTP (Brevo recomendado). Ver [configuración de correo](../EMAIL-SETUP.md).

Documentación: [informe y guion de demo](SPRINT-3-90-PERCENT-REPORT.md) · [eventos multidía](../MULTIDAY-EVENTS.md) · [caja y liquidaciones](../CASH-CLOSING-AND-SETTLEMENTS.md) · [correo](../EMAIL-SETUP.md) · [pendiente 10 % final](PENDING-FINAL-10-PERCENT.md)

### Base local sin Docker (mientras no haya base en la nube)

`DATABASE_URL=postgresql://uma:uma_local@localhost:5433/gestion` en `.env`. Con eso, `npm run dev` enciende sola la base PostgreSQL local (paquete `embedded-postgres`; datos en `.local-db/`, fuera de Git). Primera vez en otra máquina: `npm install`, `npm run db:local` en otra terminal, `npm run db:migrate` y `npm run demo:reset`. Para pasar a una base en la nube, cambia `DATABASE_URL` y ejecuta `npm run db:migrate`.
