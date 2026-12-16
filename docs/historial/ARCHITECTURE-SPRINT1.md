# Arquitectura — Sprint 1

## Vista general

```text
React/Vite → TanStack Query → REST NestJS → Prisma → PostgreSQL Railway
                                     ├→ StorageService → Cloudinary
                                     └→ MailService → SMTP → Mailpit
```

El repositorio usa workspaces npm: `apps/web`, `apps/api`, `prisma` y `docs`. La UI nunca consulta PostgreSQL ni Cloudinary directamente.

## Identidad y contexto

`users` representa una cuenta global. `global_role` solo distingue `ADMIN` y `USER`. Los roles de trabajo viven en `event_assignments`, junto con evento, scope/especialidad, estado e intervalo temporal. Esto permite que una persona sea supervisor en un evento y recargador en otro sin duplicar su cuenta.

La cookie `gi_session` contiene un JWT firmado y es HttpOnly. La cookie `gi_context` contiene únicamente el ID de la asignación elegida; no concede permisos por sí sola: el backend vuelve a comprobar que la asignación activa pertenece al usuario. Si existe una sola asignación se selecciona automáticamente; con varias, el frontend muestra “Selecciona un evento”.

## Backend

- `PrismaModule`: cliente y ciclo de conexión.
- `AuthModule`: registro, login, sesión, contexto, logout y password reset.
- `UsersModule`: lectura/edición de perfil y reemplazo de foto.
- `StorageModule`: contrato `StorageService` e implementación `CloudinaryStorageService`.
- `MailModule`: SMTP desacoplado, hoy dirigido a Mailpit.
- `AssignmentsModule`: historial y contexto del usuario; incluye un endpoint con role guard.
- `PublicEventsModule`: catálogo público filtrado por estado y fecha.

Helmet, CORS con credenciales, validación DTO, rate limiting y Swagger se configuran en la entrada de NestJS.

## Frontend

La capa `src/api` centraliza cliente, keys, queries y mutations. Las rutas privadas usan `ProtectedRoute`; `RoleGuard` evita presentar un home ajeno y el backend sigue siendo la autoridad sobre datos/operaciones.

La landing registra GSAP y ScrollTrigger una vez, crea animaciones dentro de `gsap.context()` y ejecuta `revert()` al desmontar. `prefers-reduced-motion` elimina dependencias animadas. Los paneles privados evitan parallax y priorizan velocidad/legibilidad.

## Seguridad de archivos

La API recibe multipart en memoria, restringe tamaño a 5 MB y MIME a JPEG/PNG/WEBP. Storage sube la nueva imagen; la transacción crea `media_assets` y actualiza la asociación. En reemplazo, el asset anterior se elimina solo después de confirmar la base. Un error de persistencia intenta limpiar la subida nueva.

## Decisiones para Sprint 2

- Rotación/revocación centralizada de sesiones si se necesita cierre en todos los dispositivos.
- Verificación de correo.
- Permisos granulares por acción además de rol.
- Auditoría completa de cambios de identidad y contexto.
- Implementación de entradas, QR real, recargas, ventas, devoluciones y gestión de eventos.
