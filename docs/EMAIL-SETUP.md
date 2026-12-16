# Correo electrónico: configuración y pruebas

## Resumen

La API envía correo mediante una abstracción `EmailProvider` (`apps/api/src/mail/mail-provider.ts`). `MailService` no conoce al proveedor: se elige por variables de entorno, sin tocar código.

| `MAIL_PROVIDER` | Uso | Notas |
|---|---|---|
| `smtp` (predeterminado) | Mailpit en desarrollo **o** cualquier SMTP real (Brevo recomendado) | `SMTP_HOST`, `SMTP_PORT`, `SMTP_SECURE`, `SMTP_USER`, `SMTP_PASS`. Con servidor externo exige TLS (`requireTLS`). |
| `resend` | API HTTP de Resend | `RESEND_API_KEY`. Requiere dominio verificado para enviar a cualquier destinatario. |
| `log` | Solo desarrollo y pruebas automatizadas | Escribe en el log que el correo se habría enviado. **La API se niega a arrancar con `log` si `NODE_ENV=production`.** No es un envío real. |

Variables comunes: `MAIL_FROM` (remitente, p. ej. `QPass Eventos <no-reply@tu-dominio.bo>`), `MAIL_REPLY_TO` (opcional), `APP_URL` (base de los enlaces) y `MAIL_PROVIDER_LABEL` (nombre que ve el administrador).

El administrador ve el proveedor activo en **Administración → Personal** (`GET /management/mail-status`). El panel indica si es un proveedor externo o local.

## Proveedor recomendado: Brevo (plan gratuito)

Se eligió Brevo porque su plan gratuito permite unos **300 correos al día** sin tarjeta, ofrece SMTP estándar (no hay que cambiar código) y es suficiente para recuperaciones, invitaciones y avisos de un evento universitario. Los límites pueden cambiar: verificar en la página de precios del proveedor antes de producción.

Alternativa: **Resend** (plan gratuito con límite mensual y diario menor; requiere dominio propio verificado).

### Pasos con Brevo

1. Crear una cuenta gratuita en brevo.com.
2. *Senders, Domains & Dedicated IPs*: verificar el remitente (correo) y, para buena entregabilidad, **autenticar el dominio** (registros DKIM y DMARC en el DNS del dominio).
3. *SMTP & API → SMTP*: generar una clave SMTP. Copiar el *login* y la clave.
4. En el `.env` del servidor (nunca en Git):

```env
MAIL_PROVIDER=smtp
MAIL_PROVIDER_LABEL=Brevo
SMTP_HOST=smtp-relay.brevo.com
SMTP_PORT=587
SMTP_SECURE=false        # 587 usa STARTTLS; la API exige TLS con servidores externos
SMTP_USER=<login SMTP de Brevo>
SMTP_PASS=<clave SMTP de Brevo>
MAIL_FROM=QPass Eventos <no-reply@tu-dominio-verificado>
MAIL_REPLY_TO=soporte@tu-dominio-verificado
APP_URL=https://tu-frontend-publico
```

5. Reiniciar la API y comprobar en Administración → Personal que el proveedor figura como externo.

### Desarrollo con Mailpit

```bash
docker compose up -d mailpit     # SMTP localhost:1025, bandeja http://localhost:8025
```

```env
MAIL_PROVIDER=smtp
SMTP_HOST=localhost
SMTP_PORT=1025
MAIL_PROVIDER_LABEL=Mailpit
```

## Correos que envía el sistema

| Correo | Disparador | Enlace | Validez |
|---|---|---|---|
| Recuperación de contraseña | `/forgot-password` | `/reset-password?token=…` | 30 min, un solo uso; al usarse invalida los demás enlaces del usuario |
| Invitación de entrada a tercero | Aprobación del pago de una compra con beneficiario distinto al comprador | `/invitacion?token=…` | 30 días, un solo uso |
| Entrada confirmada | Aprobación del pago | `/mis-entradas` | — |
| Invitación de personal QPass | Admin → Personal → Invitar | `/invitacion?token=…` | 7 días, un solo uso |
| Invitación de ayudante | Negocio → Ayudantes → Invitar | `/invitacion?token=…` | 7 días, un solo uso |
| Puntos por vencer | Tarea automática, 3 días antes del vencimiento, una vez por billetera con saldo | `/mi-billetera` | — |
| Actualización de soporte | Cambio de estado o respuesta en un caso | `/support` | — |

Los tokens tienen 64 caracteres hexadecimales y en la base solo se guarda su SHA-256. *Reenviar* una invitación genera un token nuevo e invalida el anterior. *Revocar* la deja inutilizable. Ninguna invitación crea contraseñas automáticas: la persona define la suya al registrarse.

Si el proveedor falla, la operación principal (aprobar el pago, invitar) **no** se revierte. El fallo queda en el log sin datos sensibles y la invitación puede reenviarse.

## Pruebas manuales con un proveedor real

> Estado en esta entrega: **envío real NO VERIFICADO**. No había credenciales de un proveedor externo durante la sesión. Las pruebas automatizadas y la demo E2E usaron `MAIL_PROVIDER=log`. Ejecutar esta lista en cuanto se configuren las credenciales.

Para cada caso anotar: destinatario, recepción (bandeja o spam), enlace correcto según `APP_URL`, token, vencimiento y uso único.

1. **Recuperación:** pedir el enlace en `/forgot-password`, abrirlo, cambiar la contraseña, iniciar sesión. Reabrir el enlace: debe decir que ya fue utilizado. Pedir dos enlaces y usar el segundo: el primero debe quedar inválido.
2. **Entrada a tercero:** comprar con beneficiario = correo sin cuenta. Aprobar el pago como admin. El beneficiario recibe la invitación, se registra desde el enlace con su CI y foto, y ve la entrada en *Mis entradas*. Reabrir el enlace: debe indicar que ya fue aceptada.
3. **Entrada a tercero con cuenta existente:** la entrada se vincula sola; el correo solo confirma.
4. **Personal QPass:** invitar a un recargador. La persona se registra desde el enlace y, al entrar, ve el panel de recargas del evento. Probar *Reenviar*: el enlace anterior debe fallar.
5. **Ayudante:** desde el negocio, invitar a un ayudante para una tienda. Tras registrarse, la persona ve *Cobrar* con esa tienda.
6. **Revocar:** revocar una invitación pendiente y abrir su enlace: debe rechazarse.
7. **Vencimiento:** con un evento de prueba cuyo vencimiento de puntos está a menos de 3 días, comprobar que llega un solo aviso por billetera.
8. **Entregabilidad:** revisar en el correo recibido que SPF/DKIM pasen (en Gmail: *Mostrar original*).
