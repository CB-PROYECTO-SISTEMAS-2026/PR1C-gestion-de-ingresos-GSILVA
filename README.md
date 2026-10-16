# Gestión de Ingresos — Sprint 1

Monorepo funcional con React + Vite, NestJS, Prisma, PostgreSQL Railway, Cloudinary, Mailpit, TanStack Query y GSAP. El producto implementa identidad, perfiles, roles/asignaciones por evento, eventos públicos y la base visual de UMA sin simuladores de roles ni datos de producto hardcodeados.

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

- [Arquitectura](docs/ARCHITECTURE.md)
- [Cambios de base](docs/DATABASE-CHANGES-SPRINT1.md)
- [Aceptación](docs/SPRINT-1-ACCEPTANCE.md)
- [Usuarios de prueba](docs/TEST-USERS.md)
- [Cloudinary](docs/CLOUDINARY.md)
- [Mailpit](docs/MAILPIT.md)
