# S3-26 — Pruebas de concurrencia e integridad

**Responsable en Trello:** Iver Diego Ortuño Ovando (QA).  
**Resultado de esta revisión:** verificación automatizada parcial; aceptación QA pendiente.

## Evidencia ejecutada

Comando ejecutado en la rama de desarrollo Mollo:

```text
npm run test -w @gestion/api -- --runInBand src/wallet/wallet-recharge.service.spec.ts src/checkout/checkout.service.spec.ts src/access-control/access-control.service.spec.ts
```

Resultado: 3 suites y 11 pruebas pasaron. Las suites cubren recarga, checkout/aforo y control de acceso.

## Revisión de integridad

- Recarga serializa la actualización del usuario y hace el movimiento y su asignación dentro de una transacción.
- Checkout bloquea la fila del evento antes de validar cupos y crear la orden.
- El registro de acceso actualiza el estado dentro de una transacción.

## Pendiente para aceptar QA

Las pruebas ejecutadas son unitarias y no prueban dos solicitudes reales simultáneas contra PostgreSQL. Falta ejecutar con dos clientes concurrentes los escenarios de saldo, compra/aforo y acceso, guardar salida/capturas y documentar cualquier error reproducible. Por ello, esta tarjeta no se declara aprobada.
