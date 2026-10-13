import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { PassportStrategy } from '@nestjs/passport';
import { ExtractJwt, Strategy } from 'passport-jwt';
import type { Request } from 'express';
import { AuthService } from './auth.service';

@Injectable()
export class JwtStrategy extends PassportStrategy(Strategy) {
  constructor(config: ConfigService, private readonly auth: AuthService) {
    super({ jwtFromRequest: ExtractJwt.fromExtractors([(req: Request) => req?.cookies?.gi_session]),
      secretOrKey: config.get('AUTH_SECRET', 'dev-only-change-me'), passReqToCallback: true });
  }
  validate(req: Request, payload: { sub: string }) { return this.auth.buildSession(BigInt(payload.sub), req.cookies?.gi_context); }
}
