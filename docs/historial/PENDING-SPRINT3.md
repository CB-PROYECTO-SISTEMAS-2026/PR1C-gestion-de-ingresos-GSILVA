# Pendientes posteriores a esta mejora

Estado al 15 de octubre de 2026. Estas tareas se documentan y **no se activan** en esta entrega.

| ID | Pendiente | Alcance futuro |
|---|---|---|
| PEND-01 | Ventanas temporales | Definir reglas de activación por fecha de evento, venta y operación. No bloquear eventos futuros durante la preparación y demostración actuales. |
| PEND-02 | Activación automática de personal | Activar roles operativos según el horario del evento después de definir las ventanas de PEND-01. La preparación y las demostraciones actuales siguen disponibles antes de la fecha del evento. |
| PEND-03 | SMTP real | Elegir y configurar proveedor para recuperación, invitaciones y notificaciones. Mailpit continúa en desarrollo. |
| PEND-04 | Invitaciones de personal UMA | Admin invita por correo; la persona define contraseña y completa su perfil y foto. Nunca generar contraseñas automáticas. |
| PEND-05 | Invitaciones de ayudantes | El negocio invita y vincula a sus ayudantes; la persona completa su cuenta. Hoy solo se asignan ayudantes existentes con membresía del negocio. |
| PEND-06 | Invitaciones de entradas a terceros | Enviar invitación real al correo de un beneficiario sin cuenta; mantener comprador y beneficiario distintos. |
| PEND-07 | Reclamo automático de entrada | Completar registro del beneficiario con contraseña, documento, teléfono y foto, y vincular la entrada de forma segura tras validar la invitación. |
| PEND-08 | Dataset de demostración | Preparar por separado datos coherentes con nombres, perfiles, fotografías, evento, negocios, tiendas, productos, personal y precios realistas. No alterar los datos actuales para hacerlo. |
| PEND-09 | Base de producción | Diseñar migración y controles de datos para un entorno productivo independiente. No limpiar ni resetear la base de desarrollo o Railway actual. |

El módulo de soporte no modifica saldos. Si un caso requiere ajuste, administración puede registrar su código `SUP-...` en el motivo del ajuste manual existente.
