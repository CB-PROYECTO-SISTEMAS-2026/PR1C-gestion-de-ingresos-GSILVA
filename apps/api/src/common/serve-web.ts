import type { NestExpressApplication } from '@nestjs/platform-express';
import type { NextFunction, Request, Response } from 'express';
import { join, resolve } from 'node:path';

/**
 * Sirve la web compilada desde la propia API (variable WEB_DIST). Se usa al publicar en un hosting con un solo
 * contenedor; en docker-compose la web la entrega Nginx y en desarrollo, Vite.
 */
export function serveWeb(app: NestExpressApplication, dist: string) {
  const root = resolve(dist);
  app.useStaticAssets(root, { setHeaders: (res: Response, path: string) => {
    if (path.startsWith(join(root, 'assets'))) res.setHeader('Cache-Control', 'public, max-age=31536000');
  } });
  // Rutas de React Router: cualquier página que no sea de la API devuelve index.html.
  app.use((req: Request, res: Response, next: NextFunction) => {
    if (req.method !== 'GET' || /^\/api(\/|$)/.test(req.path)) return next();
    res.sendFile(join(root, 'index.html'));
  });
}
