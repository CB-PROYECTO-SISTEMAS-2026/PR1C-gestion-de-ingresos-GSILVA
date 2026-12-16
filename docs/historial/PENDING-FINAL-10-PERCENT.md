# Pendiente para el 10 % final

Estado al 27 de octubre de 2026. Reemplaza a `docs/PENDING-SPRINT3.md` en lo que se superpone. PEND-03 a PEND-08 de ese documento quedaron implementados en esta entrega.

## A. Bloqueantes de puesta en marcha (requieren acceso o credenciales)

| ID | Pendiente | Estado | Cómo cerrarlo |
|---|---|---|---|
| F-01 | Base en la nube | La cuenta de Railway venció (27-10-2026); hoy se trabaja con la base local `npm run db:local`. | Crear una base PostgreSQL en un proveedor con plan gratuito (p. ej. Neon o Supabase), cambiar `DATABASE_URL`, ejecutar `npm run db:migrate` y cargar los seeds. Para conservar datos locales, `pg_dump` de la local y restaurarlos en la nueva. |
| F-02 | Revisar movimientos heredados de la billetera global | Pendiente de F-01 | Si hay filas con `wallet_id NULL` o billeteras negativas, corregirlas con un ajuste auditado `SUP-…`. |
| F-03 | Envío real de correo | **NO VERIFICADO.** Integración terminada (SMTP/Resend), sin credenciales en la sesión. | Crear cuenta en Brevo, autenticar el dominio, cargar las variables y recorrer la lista de `docs/EMAIL-SETUP.md`. |
| F-04 | Detección de rostro en dispositivos reales | **NO VERIFICADO** en cámara física. El modelo y el wasm se sirven localmente y el build los incluye, pero la detección no se ejecutó con imágenes ni cámaras reales. El servidor sí valida formato y tamaño mínimo (240 px). | Probar el registro con foto en Chrome Android, Safari iOS y escritorio: una cara, sin cara, dos caras y foto muy oscura. |
| F-05 | Impresión física de QR de 2 cm | El PDF y el tamaño en mm están probados. No se imprimió ni se escaneó en papel. | Imprimir a 2, 2,5, 3 y 4 cm en la impresora real y escanear con los teléfonos de puerta. |

## B. Funcionalidad que queda por decisión de negocio

| ID | Pendiente | Nota |
|---|---|---|
| F-06 | Ventanas operativas por fecha (antes PEND-01/02) | Sin activar a propósito, para que los eventos futuros puedan prepararse y demostrarse. Definir si la puerta, la recarga y la venta se habilitan X horas antes de cada jornada y si el personal se activa por horario. |
| F-07 | Política de comisión UMA | `SETTLEMENT_COMMISSION_RATE=0`. Definir el porcentaje y desde cuándo aplica. |
| F-08 | Ajustes en liquidaciones | El campo `adjustments_amount` existe; falta la pantalla para cargar ajustes con motivo. |
| F-09 | Pasarela de pago | Sigue el flujo de QR bancario con comprobante revisado por administración. Integrar una pasarela requiere contrato y credenciales. |
| F-10 | Base de producción independiente (antes PEND-09) | Diseñar el entorno productivo, los respaldos y las credenciales. No reutilizar la base de desarrollo. |

## C. Calidad y operación

| ID | Pendiente | Nota |
|---|---|---|
| F-11 | Prueba de carga en puerta y venta | Las pruebas de concurrencia cubren pares de operaciones simultáneas. Falta medir cientos de lecturas por minuto. |
| F-12 | Auditoría de accesibilidad completa | Hay enlace para saltar al contenido, foco visible, `prefers-reduced-motion`, etiquetas y contraste revisados a mano. Falta pasar axe/Lighthouse en todas las pantallas. |
| F-13 | Tamaño del paquete web | El chunk principal pesa unos 537 kB (173 kB gzip). Conviene dividir más las rutas de administración. |
| F-14 | Modo sin conexión en puerta | La puerta necesita red. Evaluar una cola local con sincronización posterior. |
| F-15 | Reportes en PDF | Hoy se exporta a CSV y se imprime desde el navegador. |
| F-16 | Contenido real | Las imágenes de demo son ilustraciones propias (`/assets/demo`). Faltan fotos, logos y textos reales de UMA. No se inventaron cifras, clientes ni premios. |

## Fuera de alcance (no implementar)

- Transferencia de puntos entre usuarios o entre eventos.
- Reconocimiento facial, identificación automática o almacenamiento de datos biométricos.
