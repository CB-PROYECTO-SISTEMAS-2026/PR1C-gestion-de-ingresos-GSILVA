# Mailpit y recuperación

## Levantar

```bash
docker compose up -d mailpit
```

- SMTP: `localhost:1025`
- UI: http://localhost:8025

## Probar

1. Crea una cuenta.
2. En `/forgot-password`, ingresa el correo.
3. La respuesta siempre es neutra para evitar enumeración de cuentas.
4. Abre Mailpit, entra al correo y sigue el enlace.
5. Define una contraseña válida.
6. Comprueba login con la nueva contraseña.
7. Reabre el mismo enlace: debe indicar que ya fue utilizado.

El token aleatorio nunca se guarda en texto plano: PostgreSQL conserva SHA-256, expiración, `used_at` y timestamps. Para producción, cambia las variables SMTP; AuthService sigue usando MailService sin conocer el proveedor.
