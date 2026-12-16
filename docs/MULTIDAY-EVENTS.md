# Eventos multidía

## Modelo

| Tabla | Para qué |
|---|---|
| `event_days` | Jornadas del evento: fecha (única por evento), nombre, inicio, fin, aforo propio opcional, estado `ACTIVO` / `CANCELADO`. |
| `ticket_type_days` | Qué jornadas cubre cada tipo de entrada. Un tipo que cubre todas las jornadas activas es un **Full Pass**. |
| `event_day_attendance` | Presencia DENTRO/FUERA **por jornada** y por entrada. |
| `access_logs.event_day_id` | Jornada en la que se registró cada entrada, salida o rechazo. |

`events.start_at` / `end_at` se mantienen sincronizados con la primera y la última jornada activa. Los eventos anteriores a esta versión tienen una jornada única, creada por la migración, y siguen funcionando igual. `event_attendee_state` se conserva como resumen heredado y se actualiza junto con la presencia por jornada.

## Crear un evento multidía

*Administración → Eventos → Crear evento* (asistente):

1. **Datos y fechas:** agregar jornadas con fecha, nombre, horario y aforo opcional. Cada jornada dura como máximo 48 h, no puede haber dos en la misma fecha y su aforo no supera el aforo general.
2. **Entradas:** cada tipo marca los días que cubre (chips *Día 1, Día 2…* o *Full Pass*). Cada tipo debe cubrir al menos un día. La vista de cobertura muestra, por jornada, la suma de cupos frente al aforo. Si la suma de cupos de un día supera su aforo, la API rechaza la creación y explica qué día falla.
3. **Vencimiento de puntos:** por defecto, fin de la última jornada + 30 días. Puede cambiarse, pero nunca antes del fin del evento.

## Gestionar jornadas

Pestaña **Días** del espacio de trabajo del evento:

- Agregar una jornada en una fecha libre.
- Editar el nombre, el horario o el aforo de una jornada. El aforo no puede quedar por debajo de las entradas confirmadas y reservadas de ese día.
- Cancelar una jornada solo si no tiene entradas vendidas ni reservadas. El evento debe conservar al menos una jornada activa.
- En eventos con varias jornadas, las fechas se editan aquí, no en *Configuración*.

En la pestaña **Entradas**, los días que cubre un tipo **no pueden cambiar** una vez que tiene ventas. Así nunca cambian las condiciones de una entrada ya comprada.

## Venta sin sobreventa

Al reservar, la API bloquea la fila del evento (`SELECT … FOR UPDATE`) y calcula, en la misma transacción, la ocupación de **cada jornada** que cubre el tipo elegido (confirmadas + reservas vigentes). La compra se rechaza si cualquiera de esas jornadas no tiene lugar. Un Full Pass consume un lugar en todas las jornadas. La prueba `sprint3.integration › aforo por jornada` lanza dos compras simultáneas por el último lugar y confirma que solo una prospera.

## Control de acceso por jornada

- La puerta opera **una jornada a la vez**. Por defecto se sugiere la jornada en curso; si no hay ninguna, la próxima; si ya pasaron todas, la última. El supervisor puede elegir otra con los chips de días.
- Una entrada que no incluye la jornada operada se rechaza con `DIA_NO_AUTORIZADO`. Una jornada cancelada se rechaza con `DIA_CANCELADO`.
- DENTRO/FUERA es independiente por día: haber entrado el Día 1 no deja a la persona DENTRO el Día 2.
- La actividad de la puerta y el reporte del evento muestran entradas, salidas, rechazos y presentes **por jornada**.

## Demostración

`DEMO_SEED=true DEMO_PASSWORD=… npm run seed:demo` crea *Festival QPass 2026 · Demo* con 3 jornadas, entradas de Día 1, Día 2, Día 3 y Full Pass, y una asistente con Full Pass aprobado. Ver el guion en `docs/SPRINT-3-90-PERCENT-REPORT.md`.

## Pendiente

Las **ventanas operativas por fecha** (impedir operar la puerta, recargar o vender fuera del horario real de cada jornada) siguen sin activarse a propósito, para que los eventos futuros puedan prepararse y demostrarse. Ver `docs/PENDING-FINAL-10-PERCENT.md`.
