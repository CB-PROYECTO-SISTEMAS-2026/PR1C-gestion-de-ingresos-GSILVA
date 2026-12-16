# QPass · Gestión de Ingresos

Plataforma web para gestionar eventos de principio a fin: venta de entradas con pago por QR bancario, control de acceso con QR o manilla, billetera sin efectivo por evento, ventas de negocios con stock, cajas, liquidaciones, reportes y auditoría.

| | |
|---|---|
| **Versión** | 1.0.0 (diciembre 2026) |
| **Arquitectura** | Monorepo: API REST (NestJS) + aplicación web (React) + PostgreSQL |
| **Materia** | Proyecto de Sistemas · II-2026 · Univalle · Docente: Gastón Silva Sánchez |
| **Cliente** | UMA (organizadora de eventos) |
| **Manual técnico** | [PDF](docs/Manual_Tecnico_QPass.pdf) · [Word](docs/Manual_Tecnico_QPass.docx) |
| **Diagrama entidad-relación** | [Completo y por módulos](docs/diagramas/README.md) (45 tablas) |
| **Guía para probar, presentar y grabar** | [`docs/DEMO-PRESENTACION.md`](docs/DEMO-PRESENTACION.md) |
| **Sistema en línea** | https://qpass-vorx.onrender.com (plan gratuito: si estaba dormido, la primera carga tarda cerca de un minuto) |
| **Video demostrativo** | https://youtu.be/EOBEiDXruKA (04:31) |

| Integrante | Rol | Git / rama |
|---|---|---|
| Sebastián Benjamín Condori Quiñones | Líder técnico · Backend | `sebastianCondori13` / `Condori` |
| Kevin Reizon Mollo Chambi | Base de datos · DevOps | `DevReizon` / `Mollo` |
| Kevin Leonel Gutiérrez Mérida | Frontend · UI/UX | `KevinGutierrez4` / `Gutierrez` |
| Iver Diego Ortuño Ovando | QA · Seguridad · Documentación | `DiegoOrtuno51730` / `Ortuño` |

### Inicio rápido

**Con Docker** (solo hace falta Docker Desktop abierto):

```powershell
docker compose up --build -d     # construye y enciende todo: web, API, base, gestor de base y buzón
docker compose ps                # cuando «web» diga healthy, abre http://localhost:8080
```

**Sin Docker** (solo hace falta Node.js):

```powershell
npm install                # instala todo y prepara Prisma
copy .env.example .env     # macOS / Linux: cp .env.example .env
npm run db:local           # en OTRA terminal: enciende la base y déjala abierta
npm run db:migrate         # crea las tablas
npm run demo:reset         # carga los datos de prueba con fechas de hoy
# cierra la terminal de db:local con Ctrl + C y enciende el sistema:
npm run demo               # http://localhost:5173
```

Entra con `admin@qpass.dev` y la contraseña `DemoQPass2026` (todas las cuentas en §3).

---

## 1. Requisitos

| Software | Versión | Notas |
|---|---|---|
| **Node.js** | 22 LTS (mínimo 20; probado en 24) | Incluye `npm`. Descarga: https://nodejs.org |
| **Navegador** | Chrome, Edge o Firefox actuales | |
| **Internet** | — | Para las imágenes (Cloudinary) y los mapas. |
| PostgreSQL | 15 o superior | **Opcional.** Si no lo tienes, el proyecto levanta una base PostgreSQL local automáticamente. |
| Docker Desktop | Docker Engine 24+ con Compose v2 | **Opcional.** Alternativa que no necesita Node.js: ver [Ejecutar con Docker](#ejecutar-con-docker). |

Hardware recomendado: 4 GB de RAM libres y 2 GB de disco (incluye dependencias).

> En **Windows/PowerShell** usa `npm.cmd` en lugar de `npm` si PowerShell bloquea scripts.

---

## 2. Instalación (sin Docker)

```powershell
# 1. Clona el repositorio (o descomprime el .zip) y entra a la carpeta donde está package.json
git clone https://github.com/CB-PROYECTO-SISTEMAS-2026/PR1C-gestion-de-ingresos-GSILVA.git
cd PR1C-gestion-de-ingresos-GSILVA

# 2. Instala las dependencias (API, web y base local): 2 a 10 minutos la primera vez
npm install

# 3. Crea tu archivo de configuración a partir de la plantilla
copy .env.example .env        # Windows
# cp .env.example .env        # macOS / Linux
```

> Si el paquete que recibiste ya trae un archivo `.env`, no hagas el paso 3.

### Configurar `.env`

**Para probar el sistema en tu computadora no tienes que cambiar nada:** la plantilla trae valores que funcionan. Estas son las variables principales:

| Variable | Valor de la plantilla | Para qué sirve |
|---|---|---|
| `DATABASE_URL` | `postgresql://uma:uma_local@localhost:5433/gestion` | Base local automática. Para otra PostgreSQL usa su URL. |
| `AUTH_SECRET` | Uno de prueba | Firma las sesiones y cifra los QR. En producción genera uno propio de 32+ caracteres. |
| `DEMO_PASSWORD` | `DemoQPass2026` | Contraseña de las cuentas de demostración. |
| `CLIENT_URL` / `APP_URL` | `http://localhost:5173` | Dirección de la web (CORS y enlaces de correo). |
| `MAIL_PROVIDER` | `log` | `log` muestra los correos en la consola; `smtp` o `resend` los envía de verdad. |
| `CLOUDINARY_CLOUD_NAME`, `CLOUDINARY_API_KEY`, `CLOUDINARY_API_SECRET` | Vacío | **Opcional.** Sin estas claves todo funciona y las imágenes de la demostración se ven; solo hacen falta para *subir* fotos y abrir comprobantes privados: **crear una cuenta** (la foto es obligatoria), pagar con comprobante o poner la portada de un evento. |

El resto de variables tiene valores por defecto explicados dentro de `.env.example`.

> **Seguridad:** las claves reales van solo en `.env`, que Git ignora. Se entregan por un canal privado.

### Preparar la base de datos

```powershell
# 4. En una terminal aparte, enciende la base local y déjala abierta (solo la primera vez)
npm run db:local

# 5. En la terminal principal: crea las tablas
npm run db:migrate

# 6. Carga los datos de demostración (11 eventos, 111 personas, operación completa)
npm run demo:reset
```

Cierra la terminal de `db:local` (Ctrl+C) cuando termine el paso 6: desde ahora `npm run demo` enciende la base solo.

---

## 3. Ejecutar

```powershell
npm run demo
```

Enciende la base local, la API y la web (1 a 2 minutos). Para programar usa `npm run dev`, que reinicia la API cada vez que guardas un cambio.

| Servicio | Dirección |
|---|---|
| Aplicación web | http://localhost:5173 |
| API REST | http://localhost:3000/api |
| Documentación de la API (Swagger) | http://localhost:3000/api/docs |

Detener: `Ctrl + C` en la terminal.

### Cuentas de demostración

**Todas usan la contraseña `DemoQPass2026`** (el valor de `DEMO_PASSWORD` en `.env`). Son personas ficticias.

| Rol | Correo |
|---|---|
| Administración | `admin@qpass.dev` |
| Asistente | `asistente@qpass.dev` · `user@qpass.dev` |
| Supervisor de puerta | `supervisor.access@qpass.dev` |
| Supervisor de manillas | `supervisor.wristbands@qpass.dev` |
| Recargador | `recharger@qpass.dev` · `juan.recargas@qpass.dev` |
| Devoluciones | `refunds@qpass.dev` |
| Negocio | `business@qpass.dev` · `burger@qpass.dev` · `cafe@qpass.dev` |
| Ayudante de negocio | `helper@qpass.dev` · `diego.ayudante@qpass.dev` · `kevin.ayudante@qpass.dev` · `victor.ayudante@qpass.dev` |
| Organizador | `organizer@qpass.dev` |

Qué probar con cada cuenta: [`docs/DEMO-PRESENTACION.md`](docs/DEMO-PRESENTACION.md) y sección 7.4 del manual técnico.

### Datos de prueba: actualizar las fechas o empezar de cero

```powershell
npm run demo:reset      # con el sistema encendido, en otra terminal
```

- **Cuándo usarlo:** el mismo día en que vayas a probar, presentar o grabar. Las fechas son relativas al momento en que se ejecuta: el festival Neon Pulse queda «en curso» ayer, hoy y mañana. Si los datos son de otro día, la puerta, las recargas y las tiendas aparecen sin jornada en curso.
- **Qué borra:** **todo** lo que haya en la base local, incluidas las cuentas, compras y ventas que hiciste probando. Luego recrea el escenario original. Para guardar algo antes: `npm run db:backup`.
- **Horario:** la puerta, las recargas y las tiendas de Neon Pulse operan de 07:00 a 02:00.
- Cerrar y volver a abrir el sistema **no** borra nada.

---

## 4. Comandos disponibles

| Comando | Descripción |
|---|---|
| `npm run demo` | Base local + API + web, para usar, presentar o grabar |
| `npm run dev` | Igual, pero la API se reinicia al guardar cambios (para programar) |
| `npm run db:local` | Solo la base PostgreSQL local (puerto 5433) |
| `npm run db:migrate` | Aplica las migraciones (no borra datos) |
| `npm run demo:reset` | **Vacía** la base local y carga el escenario de demostración con fechas de hoy |
| `npm run db:seed-sql` | Regenera `database/seed.sql` a partir de la base local |
| `npm run db:backup` | Respaldo de la base en `backups-local/respaldo.sql` |
| `npm run test` | Pruebas automatizadas de API y web |
| `npm run test:integration` | Pruebas de integración contra una base de pruebas (ver §6) |
| `npm run lint` | Revisión estática del código |
| `npm run build` | Compilación de producción (`apps/api/dist`, `apps/web/dist`) |
| `npm run prisma:studio` | Explorador visual de la base de datos |
| `npm run media:clean` | Lista (y con `-- --apply` borra) imágenes de Cloudinary sin uso |

### Ejecutar con Docker

```powershell
docker compose up --build -d     # la primera vez descarga y construye: unos 5 a 10 minutos
docker compose ps                # estado: db, api y web deben decir «healthy»
docker compose logs -f api       # ver los registros de la API
docker compose down              # detener; los datos se conservan
docker compose down -v           # detener y BORRAR la base
```

Funciona sin crear `.env`. Si existe, se toman de ahí `AUTH_SECRET`, `DEMO_PASSWORD` y las claves de Cloudinary.

![Contenedores de QPass](docs/diagramas/contenedores-docker.png)

| Servicio | Imagen | Dirección | Acceso |
|---|---|---|---|
| `web` | `apps/web/Dockerfile` (React compilado + Nginx) | http://localhost:8080 | Cuentas de la sección 3 |
| `api` | `apps/api/Dockerfile` (NestJS) | http://localhost:3001/api · [Swagger](http://localhost:3001/api/docs) | Cookie de sesión |
| `db` | `postgres:17-alpine`, volumen `db-data` | `localhost:5434`, base `gestion` | `uma` / `uma_local` |
| `adminer` | Gestor de la base | http://localhost:8081 | Motor *PostgreSQL*, servidor `db`, usuario `uma`, contraseña `uma_local`, base `gestion` |
| `mailpit` | Buzón que captura los correos | http://localhost:8025 | — |
| `setup` | Tarea única: migraciones y datos de demostración | — | Termina con «Exited (0)», es lo normal |

- **Actualizar las fechas o empezar de cero** (borra lo que haya en la base de Docker):
  `docker compose run --rm setup npm run demo:reset`
- **QR para probar la asignación de manillas:** `.docker-data/demo-qr-fisicos.txt`.
- **Puerto ocupado:** define otro en `.env` (`DOCKER_WEB_PORT`, `DOCKER_API_PORT`, `DOCKER_DB_PORT`, `DOCKER_ADMINER_PORT`, `MAILPIT_PORT`, `MAILPIT_SMTP_PORT`).
- La base de Docker es independiente de la de `npm run demo`; las dos formas pueden convivir.
- **Solo el buzón de correo**, para usarlo con `npm run demo`: `docker compose up -d mailpit` y `MAIL_PROVIDER=smtp` en `.env` (ver `docs/MAILPIT.md`).

---

## 5. Estructura del proyecto

```
PR1C-gestion-de-ingresos-GSILVA/
├── apps/
│   ├── api/                 API REST NestJS (módulos por dominio: auth, eventos, checkout,
│   │   ├── src/             credenciales, acceso, billetera, negocios, comercio, caja,
│   │   └── test/            liquidaciones, reportes, auditoría, soporte, correo)
│   └── web/                 Aplicación React + Vite (portada, agenda, paneles por rol)
│       ├── src/pages/       Pantallas
│       ├── src/components/  Componentes reutilizables
│       └── public/          Imágenes estáticas y modelo de detección de rostro
├── prisma/
│   ├── schema.prisma        Modelo de datos (45 tablas)
│   ├── migrations/          Migraciones versionadas
│   ├── demo-seed.ts         Escenario de demostración (npm run demo:reset)
│   └── demo-assets.*        Imágenes de la demostración (Cloudinary)
├── database/
│   ├── schema.sql           Esquema completo en SQL
│   └── seed.sql             Datos de demostración en SQL (cargar después de schema.sql)
├── docs/                    Manual técnico (DOCX y PDF), guías de presentación y despliegue
│   ├── diagramas/           Diagrama entidad-relación completo y por módulos
│   └── historial/           Informes de cada sprint y cambios de base de datos
├── releases/                Versión compilada (API y web)
├── scripts/                 Arranque, base local, respaldos y utilidades
├── .env.example             Plantilla de configuración
├── docker-compose.yml       Sistema completo en contenedores
├── Dockerfile               Imagen única para publicar en un hosting
└── render.yaml              Publicación en Render
```

---

## 6. Pruebas

```powershell
npm run test
```

Ejecuta las pruebas unitarias de la API (Jest) y de la web (Vitest). Las suites de integración, que usan PostgreSQL real, se omiten si no hay una base de pruebas configurada. Para ejecutarlas, crea una base **desechable** (nunca la de producción), aplícale las migraciones y define:

```powershell
$env:S2_TEST_DATABASE_URL="postgresql://uma:uma_local@localhost:5433/gestion_test"
$env:S3_TEST_DATABASE_URL=$env:S2_TEST_DATABASE_URL
$env:DISABLE_BACKGROUND_JOBS="true"
npm run test -w @gestion/api
```

Resultado de la versión entregada (15/12/2026), en una instalación hecha desde cero: **API 19 suites / 140 pruebas** y **web 43 pruebas**, todas aprobadas.

---

## 7. Despliegue en producción (resumen)

El `Dockerfile` de la raíz construye una sola imagen con la API y la web. Al arrancar aplica las migraciones; detrás va el HTTPS del proveedor.

- **Render (en uso):** https://qpass-vorx.onrender.com. Para repetirlo: *New → Blueprint*, elegir el repositorio y aplicar. `render.yaml` crea la base y el servicio.
- **Servidor propio:** `docker build -t qpass .` y ejecutarla con sus variables detrás de un proxy HTTPS.
- **Correo:** `MAIL_PROVIDER=smtp` con Brevo u otro SMTP (ver `docs/EMAIL-SETUP.md`). `log` está prohibido en producción.

Pasos, variables y límites: [`docs/DESPLIEGUE.md`](docs/DESPLIEGUE.md).

---

## 8. Problemas frecuentes

| Síntoma | Solución |
|---|---|
| `API_PORT 3000 ya está ocupado` | Cierra la otra instancia (`Ctrl+C`) o cambia `API_PORT` en `.env`. |
| `ECONNREFUSED ... 5433` | La base local no está encendida: ejecuta `npm run dev` o `npm run db:local`. |
| Las fotos no se ven | Revisa la conexión a internet. |
| No deja subir una foto o un comprobante | Faltan las claves de Cloudinary en `.env` (ver §2). |
| No llegan los correos | Con `MAIL_PROVIDER=log` aparecen en la consola de la API (incluido el enlace). |
| La web muestra «sin eventos en curso» | Ejecuta `npm run demo:reset` el mismo día de la demostración. |
| Docker: `port is already allocated` | Otro programa usa ese puerto: cambia `DOCKER_WEB_PORT` (u otro) en `.env`, o detén el otro contenedor. |
| Docker: `cannot find the file specified` (dockerDesktopLinuxEngine) | Docker Desktop está cerrado: ábrelo y espera a que diga «Engine running». |
| PowerShell bloquea `npm` | Usa `npm.cmd ...` o ejecuta `Set-ExecutionPolicy -Scope CurrentUser RemoteSigned`. |

---

## 9. Licencia y créditos

QPass es un proyecto académico desarrollado para UMA (Univalle, Proyecto de Sistemas, II-2026). Fotografías de la demostración: Unsplash (licencia libre) y randomuser.me; el QR bancario y los comprobantes de la demostración son ficticios.
