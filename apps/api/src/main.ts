import 'reflect-metadata';
import { ValidationPipe } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { SwaggerModule, DocumentBuilder } from '@nestjs/swagger';
import helmet from 'helmet';
import * as cookieParser from 'cookie-parser';
import { AppModule } from './app.module';
import { serveWeb } from './common/serve-web';
import { ApiExceptionFilter } from './common/api-exception.filter';

async function bootstrap() {
  const app = await NestFactory.create<NestExpressApplication>(AppModule, { bodyParser: true });
  app.setGlobalPrefix('api');
  // Detrás de un proxy (Nginx, hosting): la IP real del visitante llega en X-Forwarded-For.
  if (process.env.TRUST_PROXY) app.set('trust proxy', Number(process.env.TRUST_PROXY));
  if (process.env.WEB_DIST) serveWeb(app, process.env.WEB_DIST);
  app.use(helmet({ crossOriginResourcePolicy: { policy: 'cross-origin' } }));
  app.use(cookieParser());
  app.enableCors({
    origin: (process.env.CLIENT_URL || 'http://localhost:5173').split(','),
    credentials: true,
    methods: ['GET', 'POST', 'PATCH', 'DELETE', 'OPTIONS'],
  });
  app.useGlobalPipes(new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true, transform: true }));
  app.useGlobalFilters(new ApiExceptionFilter());
  const config = new DocumentBuilder()
    .setTitle('Gestión de Ingresos API')
    .setDescription('API de identidad, eventos, reservas, comprobantes, entradas y credenciales de acceso.')
    .setVersion('1.0')
    .addCookieAuth('gi_session')
    .build();
  SwaggerModule.setup('api/docs', app, SwaggerModule.createDocument(app, config), { customSiteTitle: 'Gestión de Ingresos · API' });
  await app.listen(Number(process.env.API_PORT || process.env.PORT || 3000));
}
void bootstrap();
