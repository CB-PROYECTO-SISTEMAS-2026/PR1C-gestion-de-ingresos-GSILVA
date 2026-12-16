import { APP_GUARD } from '@nestjs/core';
import { Controller, INestApplication, Post } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { Throttle, ThrottlerGuard, ThrottlerModule } from '@nestjs/throttler';
import * as request from 'supertest';
import { AuthController } from '../src/auth/auth.controller';

@Controller('limit-test')
class LimitController {
  @Post('register') @Throttle({ default: { limit: 5, ttl: 100 } }) register() { return { ok: true }; }
  @Post('login') @Throttle({ default: { limit: 8, ttl: 100 } }) login() { return { ok: true }; }
  @Post('forgot-password') @Throttle({ default: { limit: 4, ttl: 100 } }) forgot() { return { ok: true }; }
  @Post('reset-password') @Throttle({ default: { limit: 5, ttl: 100 } }) reset() { return { ok: true }; }
}

describe('QA-06: límites HTTP con ThrottlerGuard', () => {
  let app: INestApplication;
  beforeAll(async () => {
    const module = await Test.createTestingModule({ imports: [ThrottlerModule.forRoot([{ ttl: 100, limit: 120 }])], controllers: [LimitController], providers: [{ provide: APP_GUARD, useClass: ThrottlerGuard }] }).compile();
    app = module.createNestApplication();
    await app.init();
  });
  afterAll(async () => { await app.close(); });

  it.each([
    ['register', 5, 'register'], ['login', 8, 'login'], ['forgot-password', 4, 'forgot'], ['reset-password', 5, 'reset'],
  ])('%s permite el umbral y luego responde 429', async (path, limit, method) => {
    expect(Reflect.getMetadata('THROTTLER:LIMITdefault', AuthController.prototype[method as keyof AuthController])).toBe(limit);
    expect(Reflect.getMetadata('THROTTLER:TTLdefault', AuthController.prototype[method as keyof AuthController])).toBe(60_000);
    for (let i = 0; i < Number(limit); i++) await request(app.getHttpServer()).post(`/limit-test/${path}`).expect(201);
    await request(app.getHttpServer()).post(`/limit-test/${path}`).expect(429);
  });

  it('vuelve a permitir solicitudes al terminar el TTL', async () => {
    await new Promise(resolve => setTimeout(resolve, 120));
    await request(app.getHttpServer()).post('/limit-test/login').expect(201);
  });
});
