import { Module } from '@nestjs/common';
import { JwtModule } from '@nestjs/jwt';
import { PassportModule } from '@nestjs/passport';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { AuthService } from './auth.service';
import { AuthController } from './auth.controller';
import { JwtStrategy } from './jwt.strategy';
import { JwtAuthGuard } from './jwt-auth.guard';
import { RolesGuard } from '../common/roles.guard';
import { InvitationsModule } from '../invitations/invitations.module';

@Module({ imports: [PassportModule, InvitationsModule, JwtModule.registerAsync({ imports:[ConfigModule], inject:[ConfigService], useFactory:(c:ConfigService)=>({ secret:c.get('AUTH_SECRET','dev-only-change-me'), signOptions:{expiresIn:'7d'} }) })],
  controllers:[AuthController], providers:[AuthService,JwtStrategy,JwtAuthGuard,RolesGuard], exports:[AuthService,JwtAuthGuard,RolesGuard] })
export class AuthModule {}
