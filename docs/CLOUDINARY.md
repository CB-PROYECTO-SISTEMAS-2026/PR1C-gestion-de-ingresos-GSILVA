# Cloudinary

## Configuración

Completa en `.env`:

```dotenv
CLOUDINARY_CLOUD_NAME=
CLOUDINARY_API_KEY=
CLOUDINARY_API_SECRET=
```

No uses variables `VITE_` para secretos: Cloudinary solo se configura en NestJS. `CloudinaryStorageService` implementa `StorageService`; Auth y Users no conocen el SDK.

## Flujo de prueba

1. Levanta API y Web.
2. Abre `/register`.
3. Selecciona JPEG/PNG/WEBP menor a 5 MB.
4. Completa el registro.
5. Confirma en Cloudinary la carpeta `gestion-ingresos/profiles`.
6. Confirma en `media_assets` provider, public ID, URL segura, MIME, tamaño, nombre, ancho/alto y `uploaded_by`.
7. En Perfil reemplaza la foto: la nueva debe persistirse antes de intentar eliminar la anterior.

Pruebas negativas: archivo PDF, >5 MB, credenciales inválidas y fallo de base tras upload. La API entrega mensajes controlados y no expone el secreto.

Para GCS, crea otra implementación de `StorageService` y cambia el provider en `StorageModule`; Auth/Users no se modifican.
