# Cierre de caja y liquidación de negocios

Tasa vigente: **1 punto = Bs 1** (`POINTS_PER_BOB` en `apps/api/src/wallet/wallet-spending.ts`). Todos los importes son `NUMERIC(12,2)`; no se usan flotantes.

## 1. Cierre de caja (recargadores y operadores de devoluciones)

### Ciclo

```
OPEN ──(operador declara lo contado)──▶ SUBMITTED ──(admin observa)──▶ REVIEWED
                                            │                             │
                                            └────────(admin cierra)───────┴──▶ CLOSED
```

- **Apertura automática:** la caja se abre con la primera operación en efectivo del operador en el evento (recarga, devolución o pago de liquidación). Solo puede haber **una caja OPEN por operador y evento**, garantizado por el índice único parcial `uq_cash_session_open`.
- **Cada movimiento queda en su caja:** `wallet_transactions.cash_session_id` y `business_settlements.cash_session_id`.
- **Efectivo esperado (Bs):**
  `recargas − reversiones de recarga − devoluciones + reversiones de devolución − liquidaciones pagadas desde esa caja`.
  Las compras con puntos no mueven efectivo y no participan.
- **Declarar el cierre:** el operador indica el efectivo contado. Si hay diferencia, las notas son obligatorias. La caja pasa a `SUBMITTED` y la siguiente operación abre una caja nueva.
- **Revisión:** administración cierra (`CLOSED`) u observa (`REVIEWED`, con nota obligatoria). Todo queda en la auditoría (`CAJA_CERRADA`, `CAJA_APROBADA`, `CAJA_OBSERVADA`).
- **Reversiones:** una operación solo se revierte mientras su caja siga `OPEN`. Si ya se declaró, se gestiona con administración mediante un ajuste auditado.

### Concurrencia

La caja abierta se bloquea con `SELECT … FOR UPDATE` dentro de la misma transacción que la operación. Un cierre simultáneo espera a que termine la operación, así que ninguna recarga cae en una caja ya declarada.

### Pantallas

| Rol | Dónde |
|---|---|
| Recargador | *Recargas* → panel **Mi caja** (esperado, detalle y declarar cierre) |
| Operador de devoluciones | *Devoluciones* → panel **Mi caja** |
| Administración | *Administración → Cajas* (filtros por estado y evento, revisar, cerrar u observar) |

## 2. Liquidación de negocios

### Ciclo

```
PENDING ──(admin aprueba)──▶ APPROVED ──(pago con verificación)──▶ PAID
   └──(admin rechaza, motivo ≥ 5 caracteres)──▶ REJECTED
```

1. **Solicitud (negocio):** *Negocio → Liquidaciones*. La vista previa muestra ventas confirmadas, puntos, monto bruto, comisión y neto. El periodo va desde el fin de la última liquidación no rechazada (o el inicio del evento) hasta el momento de la solicitud: `(period_start, period_end]`. Los periodos **nunca se solapan**.
2. **Una sola abierta:** solo puede existir una liquidación `PENDING` o `APPROVED` por negocio y evento (`uq_settlement_open`), además de un bloqueo de fila sobre `event_businesses` al solicitar. Así una venta no se cobra dos veces.
3. **Comisión QPass:** `SETTLEMENT_COMMISSION_RATE` (0 ≤ r < 1). Por defecto es **0** hasta que exista una política. Neto = bruto + ajustes − comisión, nunca negativo. Cada liquidación guarda su tasa.
4. **Aprobación:** solo administración (*Administración → Liquidaciones*).
5. **Pago:** lo hace administración o un **operador de devoluciones con permiso explícito** `can_pay_settlements` en ese evento. El permiso se otorga en *Espacio del evento → Personal*. Quien paga:
   - elige al representante del negocio que recibe (debe ser `BUSINESS_USER` activo con CI y foto);
   - ve su foto y su CI completo para cotejarlo con el documento físico (**verificación manual**; no hay reconocimiento facial);
   - confirma que verificó la identidad y que no es el mismo representante.
   La fila se bloquea con `FOR UPDATE`. Un segundo pago responde `409 … Nunca se paga dos veces.` Se guarda una instantánea del nombre y del CI del receptor. Si paga un operador, el monto sale de su caja.
6. **Comprobante PDF:** `GET /settlements/:id/receipt`, disponible para administración, quien pagó y el negocio, una vez `PAID`.

### Pruebas

- `test/sprint3.integration.spec.ts › solicitud, aprobación, pago concurrente único, comprobante PDF y periodo siguiente sin solapes`: dos pagos simultáneos, solo uno prospera.
- Demo E2E (`docs/SPRINT-3-90-PERCENT-REPORT.md`): solicitud de Bs 30, aprobación, pago por el operador autorizado con PDF y segundo pago rechazado.

### Limitaciones conocidas

- `adjustments_amount` existe en el modelo, pero aún no hay pantalla para cargar ajustes (queda en 0).
- No existe anulación de ventas, así que una liquidación pagada no necesita conciliación posterior. Si en el futuro se agrega la anulación, deberá generar un ajuste en la siguiente liquidación.
- La política de comisión QPass no está definida (valor 0).
