# Guía para presentar y grabar QPass

Escenario de demostración «sistema en uso» con tres meses de historia: 11 eventos, 111 personas con fotografía real, entradas, pagos, puerta, manillas, billeteras, ventas, stock, cajas, liquidaciones, soporte y auditoría.

## 1. Antes de presentar (5 minutos)

```powershell
npm.cmd run demo         # base local + API + web, sin reinicios automáticos  →  http://localhost:5173
npm.cmd run demo:reset   # en otra terminal: vacía la base y recrea el escenario con fechas de HOY
```

> ¿Primera vez en esta computadora? Haz antes la instalación del [README](../README.md) (§2).

**Con Docker** (alternativa; muestra mejor la arquitectura):

```powershell
docker compose up --build -d                       # todo el sistema  →  http://localhost:8080
docker compose run --rm setup npm run demo:reset   # recrea el escenario con fechas de HOY
```

Con Docker cambian tres cosas de esta guía: la web está en el puerto **8080**, los códigos QR en **`.docker-data/demo-qr-fisicos.txt`** y la base se ve en Adminer (http://localhost:8081, servidor `db`, usuario `uma`, contraseña `uma_local`, base `gestion`) en lugar de Prisma Studio.

- **Para presentar o grabar usa `npm run demo`, no `npm run dev`.** En modo desarrollo la API se reinicia sola cuando Windows «toca» archivos (antivirus, indexador) y queda ~2 minutos sin responder. La primera carga tarda ~2 minutos; espera a que abra la web.
- **Ejecuta `demo:reset` el mismo día, poco antes de presentar.** Todas las fechas son relativas a ese momento: Neon Pulse queda «en curso» con su jornada 2 abierta (07:00–02:00), con personas dentro, cajas abiertas y ventas de la última hora.
- Tarda ~10 segundos y no vuelve a subir imágenes (ya están en Cloudinary).
- Necesita internet para las fotos de eventos y personas (Cloudinary). La portada usa fotos locales.
- **`demo:reset` borra lo que hayas hecho probando** (compras, cuentas nuevas, ventas) y deja el escenario original. Cerrar y abrir el sistema no borra nada.
- Neon Pulse opera de 07:00 a 02:00: graba la puerta, las recargas y las ventas dentro de ese horario.
- Para subir el comprobante de pago se necesitan las claves de Cloudinary en `.env`. Sin ellas, usa uno de los pagos que ya están por revisar.
- Contraseña de todas las cuentas: `DemoQPass2026` (el valor de `DEMO_PASSWORD` en `.env`).

## 2. Cuentas

| Rol | Correo | Qué mostrar |
|---|---|---|
| Administración | `admin@qpass.dev` | Panel, eventos, pagos, personal, negocios, cajas, liquidaciones, reportes, auditoría, crear evento |
| Asistente | `asistente@qpass.dev` (Ana Rojas) | Mis entradas (QR virtual de Neon Pulse, manilla física de Oktober), billeteras de varios eventos, compras, soporte |
| Supervisor de puerta | `supervisor.access@qpass.dev` (Samuel) | Control de puerta en vivo de Neon Pulse |
| Supervisor de manillas | `supervisor.wristbands@qpass.dev` (Sofía) | Asignar manilla a Sebastián Torrez, Jorge Salazar o Natalia Arce (pueden entrar hoy) |
| Recargador | `recharger@qpass.dev` (René) | Recargas, caja abierta y arqueo por billetes |
| Recargador por días | `juan.recargas@qpass.dev` | Caja con diferencia de Bs −20 por revisar |
| Devoluciones | `refunds@qpass.dev` (Rita) | Devoluciones y entrega de liquidaciones (Café Andino aprobada) |
| Negocio | `business@qpass.dev` (Urban Drinks) | Stock por tienda, ventas, ayudantes, liquidación |
| Negocio | `burger@qpass.dev` · `cafe@qpass.dev` | Urban Burger (liquidación pendiente) · Café Andino |
| Ayudantes | `helper@qpass.dev` · `diego.ayudante@qpass.dev` · `kevin.ayudante@qpass.dev` · `victor.ayudante@qpass.dev` | Cobro con QR en Barra Central, Food Truck, Café, Barra VIP |
| Organizador | `organizer@qpass.dev` (Olivia) | Consulta de Andes Sound y Countdown |
| Usuario | `user@qpass.dev` (Pablo) | Reserva esperando pago (para mostrar el pago con QR) |

Público adicional: 96 cuentas `nombre.apellido@demo.qpass.dev`.

## 3. Eventos del escenario

| Evento | Estado | Para qué sirve |
|---|---|---|
| Neon Pulse Cochabamba 2026 | **En curso** (ayer, hoy, mañana) | Operación en vivo con **manillas físicas y QR virtuales**: puerta, asignación de manillas, recargas, ventas, stock (papas agotadas, Coca VIP baja) y cajas abiertas |
| Oktober Fest Santa Cruz 2026 | **A la venta** (en 9 días) | Se compra con **manilla física**; 3 comprobantes por revisar, invitación a un amigo sin cuenta, invitaciones de personal; aún sin lote de QR (para mostrar cómo se genera) |
| Countdown 2027 Cochabamba | **A la venta** (31 de diciembre) | Entrada con QR en el teléfono, 2 comprobantes por revisar, reserva esperando pago |
| Electro Carnaval Oruro 2027 | **A la venta** (preventa) | Periodo de venta limitado |
| Andes Sound Festival La Paz 2026 | Finalizado hace 5 días | Liquidaciones pagada / aprobada / pendiente, mesa de devoluciones post-evento |
| Rock en el Valle Tarija 2026 | Finalizado hace 3 semanas | Todo cerrado: cajas aprobadas y negocios liquidados |
| Noche de Stand-up La Paz | Finalizado hace 33 días | Evento de teatro, puntos vencidos |
| Noche de Gala QPass 2026 | Finalizado hace 45 días | Cena show, puntos vencidos con historial |
| Feria Sabores de Bolivia 2026 | Finalizado hace 2 meses | Dos días con **manillas físicas**, tres liquidaciones pagadas (una con ajuste), caja observada |
| Bienvenida Univalle 2026 | Finalizado hace 12 semanas | Fiesta universitaria con QR, pagos rechazados y vencidos |
| Jazz Festival Sucre 2026 | Cancelado | Estado visible, historial conservado |

## 4. Video de entrega (máximo 5 minutos)

**Video entregado:** https://youtu.be/EOBEiDXruKA (04:31, No listado). Lo que sigue es el guion, por si hay que grabarlo de nuevo.

La plantilla del docente pide entre **2 y 5 minutos**, sin cortes bruscos, en YouTube como **Público o No listado** (nunca Privado), y que se vean tres cosas: el flujo por roles, la base de datos en vivo y la arquitectura en ejecución.

**Antes de grabar:** con Docker abierto, `docker compose up --build -d` y luego `docker compose run --rm setup npm run demo:reset`.

**Varias cuentas a la vez en un solo navegador:** abre cada rol con su propia dirección; cada una guarda su sesión por separado (en Chrome y Edge no hay que configurar nada). No uses varias ventanas de incógnito: comparten la misma sesión.

| Dirección | Cuenta |
|---|---|
| http://asistente.localhost:8080 | `asistente@qpass.dev` |
| http://admin.localhost:8080 | `admin@qpass.dev` |
| http://manillas.localhost:8080 | `supervisor.wristbands@qpass.dev` |
| http://puerta.localhost:8080 | `supervisor.access@qpass.dev` |
| http://recarga.localhost:8080 | `recharger@qpass.dev` |
| http://negocio.localhost:8080 | `business@qpass.dev` |
| http://tienda.localhost:8080 | `helper@qpass.dev` |

Inicia sesión con calma: el sistema admite 8 intentos por minuto.

| Parte | Qué mostrar | Cuenta |
|---|---|---|
| Inicio | Portada 3D, integrantes y las tres partes del video. | sin sesión |
| 1 · Flujo por roles | Comprar una entrada de Countdown 2027 y subir el comprobante. | asistente |
| | *Pagos de entradas*: aprobar ese comprobante. El asistente ya ve su QR en *Mis entradas*. | admin, asistente |
| | Asignar una manilla a Sebastián Torrez (código en `.docker-data/demo-qr-fisicos.txt`). | manillas |
| | Puerta: verificar foto y CI, registrar la entrada y repetir el código para mostrar el rechazo. | puerta |
| | Recargar Bs 100. | recarga |
| | Crear un producto con precio y stock, y venderlo con la misma manilla. | negocio, tienda |
| | *Cierres de caja* y *Reportes*. | admin |
| 2 · Base de datos en vivo | Diagrama entidad-relación y, en Adminer (http://localhost:8081), consultas a `sales` y `wallet_transactions` con las operaciones recién hechas. | — |
| 3 · Arquitectura y Docker | Diagrama de contenedores, `docker compose ps` con los servicios en *healthy* y Swagger en http://localhost:3001/api/docs. | — |

**Si se graba otro:** cambiar la URL y la duración en el manual (`docs/Manual_Tecnico_QPass.docx`, portada y sección 2.3), volver a exportar el PDF con el mismo nombre y cambiar la URL en la tabla inicial del `README.md`.

## 5. Guion largo, para una presentación en vivo (10–15 minutos)

**Parte 1 · Lo que ve un cliente** (sin iniciar sesión)

1. **Portada** (`/`): dejar correr el recorrido 3D con el botón ▶ (ciudad → entradas → puerta → recargas → tiendas → tu noche), luego bajar despacio: cifras, eventos, vitrina 3D, «Cómo funciona», laboratorio de manillas y «Tu noche, paso a paso».
2. **Agenda** (`/eventos`): abrir **Oktober Fest** y mostrar jornadas, precios y que la entrada es una manilla física.

**Parte 2 · Comprar** (Ana, `asistente@qpass.dev`)

3. Oktober Fest → *Seleccionar entradas* → una para Ana y otra para un amigo → reservar → QR bancario → subir comprobante.
4. *Mis entradas*: el QR virtual de Neon Pulse y las entradas con manilla física. *Mi billetera*: saldo y movimientos de varios eventos.

**Parte 3 · Aprobar el pago** (`admin@qpass.dev`)

5. *Pagos de entradas*: aprobar el comprobante recién subido (y mostrar un rechazo con motivo).
6. *Panel*: cifras reales de tres meses de operación.

**Parte 4 · El evento en curso: Neon Pulse**

7. **Manillas** (Sofía, `supervisor.wristbands@qpass.dev`): buscar a **Sebastián Torrez** y asignarle un QR de `.local-db/demo-qr-fisicos.txt` (o escanear uno impreso del lote).
8. **Puerta** (Samuel, `supervisor.access@qpass.dev`): escanear esa manilla → se ve la foto de Sebastián → *Entrada registrada*. Probar con la entrada de un día que no corresponde para ver el rechazo.
9. **Recargas** (René, `recharger@qpass.dev`): recargar Bs 100 a Sebastián con su manilla.
10. **Tienda** (Helena, `helper@qpass.dev`): cobrarle una bebida en Barra Central; el stock baja solo.
11. **Devoluciones** (Rita, `refunds@qpass.dev`): devolverle el saldo restante al salir.

**Parte 5 · Cierre de la noche** (`admin@qpass.dev`)

12. *Cierres de caja*: la caja de Juan con Bs −20 por revisar.
13. *Liquidaciones*: Café Andino aprobada (por entregar) y Urban Burger pendiente del Andes Sound; historial de liquidaciones pagadas de meses anteriores.
14. *Reportes* y *Auditoría*: quién hizo qué, cuándo y por qué.

## 6. Mantenimiento

| Comando | Qué hace |
|---|---|
| `npm run demo:reset` | Vacía la base local y recrea el escenario (solo bases locales salvo `DEMO_SEED=true`) |
| `npm run demo:assets` | Sube a Cloudinary las imágenes demo que falten (ya están subidas; manifiesto en `prisma/demo-assets.json`) |
| `npm run media:clean` | Muestra qué archivos de Cloudinary no usa la base; con `-- --apply` los borra y guarda la lista en `backups-local/` |
| `npm run db:backup` | Respaldo lógico de la base en `backups-local/respaldo.sql` |

Imágenes: fotografías de [Unsplash](https://unsplash.com/license) (uso libre), retratos de prueba de randomuser.me, y logos, QR de cobro y comprobantes generados para la demo con un banco ficticio («Mi Banco Demo», sin validez bancaria).
