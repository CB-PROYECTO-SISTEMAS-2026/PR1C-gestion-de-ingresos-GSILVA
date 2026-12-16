# Gestión de Ingresos — QPass · Estado final del sistema

Fecha: 15 de diciembre de 2026. Este documento resume qué está terminado, cómo ejecutarlo, cómo demostrarlo y qué queda fuera del alcance.

## 1. Clasificación

| Alcance | Estado |
|---|---|
| Sprint 1 (identidad, roles, eventos, landing) | COMPLETO |
| Sprint 2 (entradas, pagos, QR, manillas, accesos) | COMPLETO |
| Sprint 3 (billetera por evento, ventas, stock, devoluciones, caja, liquidaciones, reportes, horarios) | COMPLETO |
| Rediseño QPass (portada 3D, marca, datos de demostración) | COMPLETO |
| Docker (web, API, base, gestor y buzón) | COMPLETO |
| Proyecto | LISTO PARA ENTREGA |

## 2. Cómo ejecutar

Con Docker: `docker compose up --build -d` y abrir http://localhost:8080 (detalle en el [README](../README.md#ejecutar-con-docker)). Sin Docker:

```bash
npm install
copy .env.example .env   # en macOS / Linux: cp .env.example .env
npm run db:local         # en otra terminal: enciende la base local
npm run db:migrate       # crea las tablas
npm run demo:reset       # carga el escenario demo con fechas de hoy
npm run demo             # base local + API + web
```

Web: http://localhost:5173 · API: http://localhost:3000/api · Swagger: http://localhost:3000/api/docs

Con `MAIL_PROVIDER=log` los correos (recuperación, invitaciones) se imprimen en la consola de la API con su enlace.

## 3 y 4. Cuentas y escenario de demostración

El escenario se regenera completo con `npm run demo:reset` (11 eventos, 111 personas con foto). Cuentas, eventos y guion de presentación en **[DEMO-PRESENTACION.md](DEMO-PRESENTACION.md)**.

## 5. Reglas clave implementadas

- **Ventanas operativas**: cada asignación tiene horario automático por rol (manillas 3 h antes, puerta/recargas/ayudantes 1 h antes, devoluciones desde el inicio) o personalizado, y puede cubrir todo el evento o días específicos. Fuera de horario la API responde 403 aunque se llame al endpoint a mano. La web muestra «Próxima asignación» con la hora exacta de habilitación.
- **Selección de evento de trabajo**: una asignación en horario → entra directo; varias → selector agrupado (en horario, próximas, sin horario, finalizadas).
- **Estados del evento**: Programado → En curso → Finalizado por fecha (job idempotente). Finalizado: sin ventas, recargas ni nuevos ingresos; sí salidas, devoluciones, cierres, reportes y liquidaciones. Cancelado: solo devoluciones de saldo.
- **Administración** supervisa: ya no opera puerta, manillas, recargas ni ventas (API y menú).
- **Billetera por evento** con vencimiento (fin + 30 días o fecha configurada) y expiración idempotente.
- **Puerta por jornada**: solo registra la jornada en curso; entrar el día 1 no cuenta para el día 2.
- **Fechas**: un evento nuevo, una jornada nueva o el límite de manillas no pueden estar en el pasado; la venta de entradas termina como tarde con el evento.
- **Caja**: fondo inicial + recibido − entregado = esperado; se puede cerrar aunque el horario haya terminado; aviso al cerrar sesión con caja abierta; admin filtra por evento, operador, estado y diferencias.
- **Liquidaciones**: solo con el evento terminado; ajuste con motivo antes de aprobar; nunca doble pago; comprobante PDF.
- **Zona horaria**: todo se guarda en UTC y se muestra/edita en hora de Bolivia (America/La_Paz) en formato 24 h.

## 6. Migraciones (todas aditivas)

- `20261103010000_final_operational_windows`: `active_from/active_until`, tabla `event_assignment_days`, trazabilidad de ajustes de liquidación e índices únicos condicionales (una reversión por operación, una credencial activa por entrada, etc.).
- `20261103020000_cash_opening_float`: fondo inicial de caja.

Se aplican con `npm run db:migrate` sobre una base vacía o existente.

## 7. Pruebas y build

- API: 19 suites y 140 pruebas, todas en verde (incluye pruebas nuevas de ventanas operativas, estados del evento y ajustes de liquidación). Las de integración usan la base desechable `gestion_test`.
- Web: 43/43.
- Lint sin errores; `npm run build` de API y web correcto.

## 8. Pendiente que depende de terceros (no es funcionalidad faltante)

| Tema | Estado |
|---|---|
| Envío real de correo (Brevo/Resend) | IMPLEMENTADO / PENDIENTE VERIFICACIÓN EXTERNA (faltan credenciales) |
| Publicación en internet | PREPARADA (`Dockerfile`, `render.yaml` y [DESPLIEGUE.md](DESPLIEGUE.md)); falta una cuenta de hosting |
| Detección de rostro en cámaras reales y QR de 2 cm impresos | Implementado; requiere prueba física |
| Comisión QPass | 0 % hasta que QPass defina la política (`SETTLEMENT_COMMISSION_RATE`) |

Mejoras futuras sugeridas: pasarela de pago, facturación fiscal, app móvil nativa, modo sin conexión en puerta, reportes PDF del servidor.
