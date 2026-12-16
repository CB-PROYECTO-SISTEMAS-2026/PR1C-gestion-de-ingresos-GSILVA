# Publicar QPass en internet

El `Dockerfile` de la raíz construye **una sola imagen** con la API y la web juntas: un solo dominio, HTTPS del proveedor y la cookie de sesión siempre propia. Al arrancar aplica las migraciones y, si la base está vacía y `DEMO_SEED=true`, carga la demostración.

**Publicación actual:** https://qpass-vorx.onrender.com (Render, plan gratuito). Se publica desde una copia privada del repositorio, `sebastianCondori13/qpass`, porque el de la organización necesita la autorización de su administrador. Cada cambio en la rama `main` de esa copia se publica solo.

## Opción A · Render (gratuita, sin tarjeta para empezar)

`render.yaml` ya describe la base PostgreSQL y el servicio web.

1. Entra a https://dashboard.render.com con tu cuenta de GitHub.
2. **New → Blueprint** y elige el repositorio. Si pertenece a una organización, quien la administra debe autorizar antes la aplicación de Render.
3. Elige la rama `main`. Render muestra lo que va a crear: `qpass-db` y `qpass`.
4. Escribe las claves de Cloudinary cuando las pida (o déjalas vacías y complétalas después en *Environment*: mientras tanto no se pueden crear cuentas nuevas ni subir comprobantes). `AUTH_SECRET` se genera solo.
5. **Apply.** La primera vez construye la imagen y carga los datos; puede tardar 15 minutos o más.
6. Abre la dirección que muestra el servicio (`https://….onrender.com`) e inicia sesión con una cuenta de demostración.

Límites del plan gratuito (pueden cambiar; revisa https://render.com/docs/free): el servicio se duerme tras un rato sin visitas y la primera carga siguiente tarda cerca de un minuto; la base gratuita vence a los 30 días.

## Opción B · Servidor propio (VPS con Docker)

```bash
git clone https://github.com/CB-PROYECTO-SISTEMAS-2026/PR1C-gestion-de-ingresos-GSILVA.git qpass && cd qpass
docker build -t qpass .
docker run -d --name qpass --restart unless-stopped --env-file produccion.env -p 127.0.0.1:3000:3000 qpass
```

Delante va un proxy con HTTPS (Caddy o Nginx con Let's Encrypt) hacia `127.0.0.1:3000`. La base puede ser administrada (Neon, Supabase, RDS) o una PostgreSQL 15+ del mismo servidor.

## Variables

| Variable | Valor |
|---|---|
| `DATABASE_URL` | Conexión a PostgreSQL 15 o superior |
| `AUTH_SECRET` | Cadena aleatoria de 32+ caracteres. Si cambia, se cierran las sesiones y los QR cifrados dejan de poder mostrarse |
| `APP_URL`, `CLIENT_URL` | Dirección pública (`https://…`). En Render se toman solas |
| `PORT` | Puerto interno. Render lo define; por defecto 3000 |
| `TRUST_PROXY` | Saltos de proxy hasta el visitante, para contar por persona los intentos de inicio de sesión: `3` en Render, `1` con un solo proxy propio |
| `CLOUDINARY_*` | Claves para subir imágenes. Sin ellas el sitio funciona con las cuentas de demostración, pero no se pueden crear cuentas nuevas (la foto es obligatoria) ni subir comprobantes o portadas |
| `MAIL_PROVIDER`, `SMTP_*` | Correo real: ver [EMAIL-SETUP.md](EMAIL-SETUP.md). Sin SMTP configurado, los correos no se envían |
| `DEMO_SEED` | `true` carga la demostración si la base está vacía. **No usar con datos reales** |
| `DEMO_AUTO_REFRESH` | `true` **borra y recrea** la demostración al arrancar cuando el festival en curso ya terminó. Solo para sitios de muestra |
| `DEMO_PASSWORD` | Contraseña de las cuentas de demostración |

## Antes de usarlo con público real

- Quitar `DEMO_SEED` y `DEMO_AUTO_REFRESH`, y empezar con una base vacía: las cuentas de demostración tienen una contraseña publicada en este repositorio.
- `AUTH_SECRET` propio, respaldo diario de la base y SMTP verificado.
- Plan de pago, para que el servicio no se duerma.
