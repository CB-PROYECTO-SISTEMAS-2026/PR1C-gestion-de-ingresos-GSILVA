# Aceptación Sprint 1

## Implementado y verificado localmente

- [x] Monorepo React/NestJS/Prisma.
- [x] Landing cinematográfica: hero multicapa, parallax, expansión, sticky story y escena QR.
- [x] Datos públicos a través de API y TanStack Query, sin arrays de eventos en el producto.
- [x] Registro multipart, validación doble, foto obligatoria y Argon2id.
- [x] Cloudinary detrás de `StorageService`.
- [x] Login, cookie HttpOnly, `/auth/me`, logout y guards.
- [x] Recuperación con token hasheado, expirable y de un solo uso.
- [x] MailService desacoplado y Mailpit en Compose.
- [x] Perfil editable y actualización segura de foto.
- [x] Selector de contexto para múltiples asignaciones.
- [x] Homes para todos los roles y empty/proximamente states honestos.
- [x] Swagger.
- [x] Build API y Web.
- [x] Lint API y Web.
- [x] 18 pruebas backend y 2 pruebas frontend.
- [x] Sin `DemoSwitcher`, roles hardcodeados por email, balances ficticios ni checkout falso.

## Verificación condicionada al entorno externo

- [ ] Ejecutar migraciones sobre Railway: bloqueado aquí por `EAI_AGAIN`.
- [ ] Probar subida real Cloudinary: la misma restricción impide salida al proveedor.
- [ ] Levantar Mailpit con Docker: Docker no está instalado en este contenedor.
- [ ] Capturas visuales automatizadas: el navegador remoto bloqueó `localhost` (`ERR_BLOCKED_BY_CLIENT`).

Estos puntos tienen configuración y código listos, pero requieren una máquina con acceso TCP/Internet y Docker. No se declaran falsamente como ejecutados.

## Evidencia de comandos

```text
npm run build  → API y Web OK
npm run lint   → API y Web OK
npm run test -w @gestion/api → 18/18 OK
npm run test -w @gestion/web → 2/2 OK
```

## QA manual recomendado

1. Abrir landing a 1440 px, 768 px y 390×844.
2. Recorrer hasta el final y observar diferencia de velocidad entre hero background/foreground.
3. Comprobar expansión de imagen, sección sticky y QR.
4. Activar reduced motion del sistema y confirmar contenido estático completo.
5. Registrar una cuenta con archivo válido y probar rechazos por tipo/tamaño.
6. Usar Mailpit para un reset y reintentar el mismo token.
7. Probar una cuenta con dos asignaciones activas y cambiar contexto.
