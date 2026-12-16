# Versión compilada

`QPass-v1.0.0-compilado.zip` contiene el resultado de `npm run build`: la API (`apps/api/dist`) y la web (`apps/web/dist`).

## Usarla

1. Sigue la instalación del [README](../README.md) hasta cargar los datos (`npm run demo:reset`) y deja abierta la terminal de `npm run db:local`.
2. Descomprime el `.zip` en la carpeta raíz del proyecto.
3. Agrega esta línea al archivo `.env`:

   ```dotenv
   WEB_DIST=apps/web/dist
   ```

4. Ejecuta `node apps/api/dist/src/main.js` y abre http://localhost:3000. La API entrega también la web.

Para volver a generarla: `npm run build`.
