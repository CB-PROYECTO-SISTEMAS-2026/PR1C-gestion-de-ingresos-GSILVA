# S3-27 — Pruebas de permisos

**Responsable en Trello:** Iver Diego Ortuño Ovando (QA).  
**Resultado de esta revisión:** verificación automatizada parcial; aceptación QA pendiente.

## Evidencia ejecutada

Comando ejecutado en la rama de desarrollo Condori:

```text
npm run test -w @gestion/api -- --runInBand src/assignments/assignments.service.spec.ts src/auth/auth.controller.spec.ts src/auth/supervisor-routing.spec.ts src/event-management/event-management.service.spec.ts src/access-history/access-history.service.spec.ts
```

Resultado reportado por Jest: 4 suites y 22 pruebas pasaron (asignaciones, autenticación, gestión de eventos e historial de accesos).

## Pendiente para aceptar QA

Falta recorrer con cuentas de prueba todos los roles y eventos asignados, registrar endpoints permitidos y rechazados con evidencia, y verificar denegaciones en el entorno API + WEB. La suite no cubre por sí sola la matriz completa; esta tarjeta no se declara aprobada.
