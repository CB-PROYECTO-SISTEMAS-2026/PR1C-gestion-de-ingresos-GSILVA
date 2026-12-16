# Diagrama entidad-relación

Modelo físico de la base: **45 tablas, 413 columnas y 124 relaciones**, leído directamente de PostgreSQL con todas las migraciones aplicadas. Cada diagrama muestra llaves primarias (PK), llaves foráneas (FK), valores únicos (UQ), tipos de datos, columnas que admiten nulo (`?`) y cardinalidades en notación «pata de gallo».

**Diagrama completo:** [PDF](DER-completo.pdf) (vectorial, se puede ampliar sin perder calidad) · [SVG](DER-completo.svg) · [PNG](DER-completo.png)

[![Diagrama completo](DER-completo.png)](DER-completo.pdf)

## Por módulos

Cada relación aparece en el módulo de la tabla que tiene la llave foránea. Las cajas punteadas son tablas de otros módulos.

| Módulo | Tablas | Contenido |
|---|---|---|
| [1. Identidad y soporte](#1-identidad-y-soporte) | 6 | Personas, imágenes, cambios de foto, recuperación de contraseña, soporte y avisos |
| [2. Organizaciones y eventos](#2-organizaciones-y-eventos) | 6 | Organizadores, eventos, jornadas y tipos de entrada |
| [3. Compras y entradas](#3-compras-y-entradas) | 3 | Pedidos, comprobantes de pago y entradas |
| [4. Credenciales y control de acceso](#4-credenciales-y-control-de-acceso) | 6 | Lotes de QR, manillas, asignaciones, ingresos y presencia |
| [5. Personal del evento e invitaciones](#5-personal-del-evento-e-invitaciones) | 4 | Roles por evento y por jornada, ayudantes e invitaciones |
| [6. Billetera sin efectivo](#6-billetera-sin-efectivo) | 6 | Billetera por evento, lotes de puntos, movimientos y devoluciones |
| [7. Negocios, tiendas y stock](#7-negocios-tiendas-y-stock) | 9 | Negocios, tiendas, productos e inventario |
| [8. Ventas, cajas, liquidaciones y auditoría](#8-ventas-cajas-liquidaciones-y-auditoría) | 5 | Ventas, cierres de caja, pagos a negocios y registro de auditoría |

### 1. Identidad y soporte
![Módulo 1](modulo-1-identidad.png)

### 2. Organizaciones y eventos
![Módulo 2](modulo-2-eventos.png)

### 3. Compras y entradas
![Módulo 3](modulo-3-compras.png)

### 4. Credenciales y control de acceso
![Módulo 4](modulo-4-acceso.png)

### 5. Personal del evento e invitaciones
![Módulo 5](modulo-5-personal.png)

### 6. Billetera sin efectivo
![Módulo 6](modulo-6-billetera.png)

### 7. Negocios, tiendas y stock
![Módulo 7](modulo-7-negocios.png)

### 8. Ventas, cajas, liquidaciones y auditoría
![Módulo 8](modulo-8-cierre.png)
