# Sprint 3 — Informe de avance (≈ 90 %)

Fecha: 27 de octubre de 2026. Rama de trabajo: `feature/sprint2-80` (sin commits: el equipo gestiona Git manualmente).

Relacionados: [DATABASE-CHANGES-SPRINT3](DATABASE-CHANGES-SPRINT3.md) · [EMAIL-SETUP](../EMAIL-SETUP.md) · [MULTIDAY-EVENTS](../MULTIDAY-EVENTS.md) · [CASH-CLOSING-AND-SETTLEMENTS](../CASH-CLOSING-AND-SETTLEMENTS.md) · [PENDING-FINAL-10-PERCENT](PENDING-FINAL-10-PERCENT.md)

## 1. Qué cambió

| Área | Entrega |
|---|---|
| Billetera por evento | `event_wallets` única por usuario y evento. El saldo es la suma de movimientos de esa billetera. Bloqueo de fila en cada operación. Un QR solo opera la billetera del evento de su entrada; un QR de otro evento se rechaza. |
| Vencimiento de puntos | `events.points_expire_at` (fin + 30 días por defecto, configurable, nunca antes del fin). Tarea automática idempotente (`uq_wallet_expiration_once`), aviso por correo 3 días antes y auditoría `PUNTOS_VENCIDOS`. |
| Eventos multidía | Jornadas, entradas por día, varios días o Full Pass. Aforo por jornada sin sobreventa. Puerta y presencia por jornada. |
| Invitaciones | Entrada para tercero (al aprobarse el pago), personal UMA y ayudantes del negocio. Token de 64 hex guardado como SHA-256, de un solo uso, con vencimiento, reenvío (rota el token) y revocación. Sin contraseñas automáticas. |
| Correo | Abstracción de proveedor (SMTP/Resend/log), Brevo recomendado, Mailpit en desarrollo y 7 plantillas HTML responsivas. |
| Identidad | CI obligatorio y normalizado (complemento y extensión bolivianos), unicidad con bloqueo consultivo y aviso de perfil incompleto. Foto obligatoria para asistentes con detección de presencia de rostro en el navegador (MediaPipe, local, **sin** reconocimiento ni biometría). Bloqueo de cambio 24 h antes y durante el evento, excepción autorizada por soporte e historial de fotos. |
| QR impreso | Tamaños de 2, 2,5, 3 (predeterminado) y 4 cm, o personalizado de 2 a 5 cm. Zona de silencio, guía de corte y código legible. |
| Inventario | Stock por evento, tienda y producto, con movimientos, umbral de stock bajo y alertas. La venta descuenta stock en la misma transacción y rechaza carritos sin stock antes de mirar el saldo. |
| Caja | Turnos OPEN → SUBMITTED → REVIEWED/CLOSED para recargadores y devoluciones, con efectivo esperado, diferencia con nota y revisión de administración. |
| Liquidaciones | PENDING → APPROVED → PAID/REJECTED. Periodos sin solape, una sola abierta, pago único con bloqueo, pagadores autorizados, verificación manual de identidad y comprobante PDF. |
| Paneles | Administración (cifras reales, alertas, próximos eventos, auditoría), negocio (ventas, stock, liquidaciones), ayudante (cobro con stock), asistente (billeteras y entradas por evento). |
| Reportes y auditoría | Reporte integral por evento (acceso por jornada, ventas, recargas y caja), exportación CSV (UTF-8 con BOM, `;`), impresión y auditoría global y por evento. |
| UI/UX | Sistema de diseño (`design-system.css`), componentes (`ui.tsx`), confirmaciones propias en lugar de `window.confirm`, validación por campo sin `alert()`, navegación por rol con secciones, y landing, explorar, detalle y "nosotros" rediseñados. Movimiento con GSAP y Lenis solo en páginas públicas, desactivado con `prefers-reduced-motion` y en pantallas táctiles. |

## 2. Regresiones QA

| Caso | Verificación |
|---|---|
| QA-03 | 501 entradas → lotes de 500 + 1 sin códigos duplicados (`credentials.spec`, `sprint3.integration`). |
| QA-05 | El token de recuperación se consume una sola vez, incluso en concurrencia, sobre PostgreSQL real (`password-reset.integration`, `password-reset-atomic`). |
| QA-06 | `ThrottlerGuard` devuelve 429 (`throttling.spec`). |
| QA-08 | Aviso de modalidad o QR virtual después del corte (`checkout-rules.spec`, `access-mode.test`). |
| P2028 | El reconciliador de reservas usa transacciones por lotes con límites (`maxWait 10 s`, `timeout 20 s`) y una guarda contra solapes. Es idempotente (`sprint3.integration › P2028`). |

## 3. Verificación ejecutada

| Comprobación | Resultado |
|---|---|
| API `tsc --noEmit` y `eslint` | Sin errores |
| API Jest (17 suites; las de integración sobre PostgreSQL local desechable) | **121/121** |
| Web `tsc`, `eslint` y Vitest | Sin errores, **43/43** |
| Build de producción web (Vite) y API (Nest) | OK |
| Demo E2E por HTTP contra la API real (`gestion_e2e` + `seed:demo`) | **23/23 pasos** |
| Revisión visual con Chrome headless (≈ 29 pantallas, escritorio y 390 px) | Sin errores de página ni desbordamiento horizontal |

**No verificado:** migración en Railway, envío real de correo, detección de rostro con cámara real e impresión física del QR. Ver [PENDING-FINAL-10-PERCENT](PENDING-FINAL-10-PERCENT.md).

## 4. Guion de demostración (22 pasos)

Preparación en una base **local o de demo** (nunca Railway de producción):

```bash
npx prisma migrate deploy
DEMO_SEED=true DEMO_PASSWORD='DemoUma2026!' npm run seed:demo
npm run dev            # API :3000 y web :5173 (Mailpit opcional: docker compose up -d mailpit)
```

Las cuentas usan `DEMO_PASSWORD`: `admin@`, `asistente@`, `supervisor.access@`, `supervisor.wristbands@`, `recharger@`, `refunds@`, `business@` y `helper@uma.dev`.

| # | Rol | Acción | Qué mostrar |
|---|---|---|---|
| 1 | Visitante | Abrir `/` y `/eventos` | Landing, buscador y tarjeta del *Festival UMA 2026 · Demo* |
| 2 | Visitante | Abrir el detalle del evento | Programa de 3 jornadas, entradas por día y Full Pass, mapa |
| 3 | Visitante | `/register` | CI con complemento, foto con aviso y detección de rostro, errores por campo |
| 4 | Admin | `/admin` | Panel con cifras reales, alertas y auditoría reciente |
| 5 | Admin | Espacio del evento → **Días** | 3 jornadas, aforo por día y cobertura de entradas |
| 6 | Admin | Pestaña **Configuración** | Vencimiento de puntos (fin + 30 días) editable y auditado |
| 7 | Admin | Pestaña **Personal** → invitar a un recargador | Invitación enviada (Mailpit/log), reenviar y revocar |
| 8 | Asistente | `/my-tickets` | Full Pass con chips de los 3 días y credencial QR |
| 9 | Recargador | `/recharger` → escanear o pegar QR | Foto y nombre del titular, billetera **del evento**, saldo 0 |
| 10 | Recargador | Recargar Bs 150 | Movimiento y panel **Mi caja** con esperado Bs 150 |
| 11 | Asistente | `/mi-billetera` | Billetera del evento: 150 pts y fecha de vencimiento |
| 12 | Puerta | `/supervisor/access` | Jornada sugerida (Día 1) y registro de entrada |
| 13 | Puerta | Elegir Día 2 y registrar salida | Rechazo: no figura DENTRO ese día (presencia por jornada) |
| 14 | Ayudante | `/helper` | Productos con **stock bajo** o **agotado** |
| 15 | Ayudante | Vender 2 Coca Cola (30 pts) | Saldo 120, stock descontado, "Mis ventas" |
| 16 | Ayudante | Intentar 9 Limonadas | Rechazo por stock antes de cobrar |
| 17 | Devoluciones | `/refunds` → devolver Bs 20 | Caja de devoluciones y saldo actualizado |
| 18 | Recargador | Declarar cierre con Bs 140 | Diferencia de Bs 10 con nota obligatoria. Admin → **Cajas**: observar o cerrar |
| 19 | Negocio | `/business` y Productos | Alertas de stock y reposición de 20 Limonadas |
| 20 | Negocio | `/business/settlements` → solicitar | Liquidación de Bs 30 (comisión 0) |
| 21 | Admin → Devoluciones | Aprobar en **Liquidaciones**. El operador autorizado paga en `/settlements/pay` con verificación manual | Comprobante PDF. Un segundo pago responde "Nunca se paga dos veces" |
| 22 | Admin | Pestaña **Reportes** del evento y **Auditoría** | Acceso por jornada, ventas, caja, CSV y rastro de RECARGA, VENTA, DEVOLUCION, CAJA_CERRADA y LIQUIDACION_PAGADA |

Los pasos 9 a 22 están automatizados como prueba HTTP (23 comprobaciones, incluida la denegación 403 de un asistente en el panel admin). El resultado de la última ejecución fue 23/23.

## 5. Decisiones relevantes

- **Billetera por evento en lugar de global:** evita que puntos de un evento financien otro y simplifica el vencimiento. La migración conserva el ledger tal cual (ver movimientos heredados).
- **Brevo** como proveedor gratuito recomendado por SMTP estándar; Resend como alternativa. Mailpit se mantiene en desarrollo. La API no arranca con `MAIL_PROVIDER=log` en producción, para no fingir envíos.
- **MediaPipe BlazeFace local** (Apache-2.0): solo responde "hay exactamente un rostro visible". No identifica personas ni guarda vectores biométricos.
- **Lenis + GSAP** (gratuitos) solo en páginas de marketing; las pantallas operativas (puerta, cobro, caja) no tienen animaciones.
- Las ventanas operativas por fecha siguen sin activarse para no bloquear demostraciones de eventos futuros.
