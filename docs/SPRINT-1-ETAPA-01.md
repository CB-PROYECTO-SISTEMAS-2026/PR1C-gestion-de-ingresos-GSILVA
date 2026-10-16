# Etapa S1-01 — Usuarios, roles y asignaciones por evento

Esta etapa habilita la administración de asignaciones por evento. El rol global del usuario permanece en `users.global_role`; el rol operativo se guarda en `event_assignments.role` y `event_assignments.scope`.

## Endpoints

Todos los endpoints requieren una sesión autenticada con rol global `ADMIN`.

- `GET /api/admin/assignments`: lista asignaciones con usuario y evento.
- `POST /api/admin/assignments`: asigna un usuario a un evento.
- `PATCH /api/admin/assignments/:id`: cambia rol, especialidad o fechas de esa asignación.
- `DELETE /api/admin/assignments/:id`: finaliza la asignación sin borrar al usuario ni cambiar su rol global.

Ejemplo de creación:

```json
{
  "userId": "7",
  "eventId": "12",
  "role": "SUPERVISOR",
  "scope": "ACCESOS",
  "startDate": "2026-10-11T09:00:00.000Z",
  "endDate": "2026-10-12T09:00:00.000Z"
}
```

Los roles operativos permitidos para asignación son `ORGANIZER`, `SUPERVISOR`, `RECARGADOR`, `BUSINESS_USER`, `HELPER` y `REFUND_OPERATOR`. `ADMIN` permanece como rol global. `SUPERVISOR` requiere alcance `ACCESOS`, `MANILLAS` o `AMBOS`; los otros roles no aceptan alcance.

## Iniciar

Desde la raíz del proyecto, sigue la sección de instalación del `README.md`, configura `.env` con una base PostgreSQL accesible y aplica las migraciones. Inicia API y web con `npm run dev`. Abre `http://localhost:3000/api/docs`, autentícate como administrador y prueba los endpoints de asignaciones.

Esta etapa usa usuarios y eventos existentes en la base de datos. El cambio de rol operativo nunca actualiza `users.global_role`.
