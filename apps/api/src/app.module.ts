import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { ThrottlerModule } from '@nestjs/throttler';
import { PrismaModule } from './prisma/prisma.module';
import { StorageModule } from './storage/storage.module';
import { MailModule } from './mail/mail.module';
import { AuthModule } from './auth/auth.module';
import { EventManagementModule } from './event-management/event-management.module';
import { CheckoutModule } from './checkout/checkout.module';
import { CredentialsModule } from './credentials/credentials.module';
import { HealthController } from './health.controller';
import { UsersModule } from './users/users.module';
import { AssignmentsModule } from './assignments/assignments.module';
import { PublicEventsModule } from './public-events/public-events.module';

@Module({
  controllers: [HealthController],
  imports: [
    ConfigModule.forRoot({ isGlobal: true, envFilePath: ['.env', '../../.env'] }),
    ThrottlerModule.forRoot([{ ttl: 60_000, limit: 120 }]),
    PrismaModule,
    StorageModule,
    MailModule,
    AuthModule,
    EventManagementModule,
    CheckoutModule,
    CredentialsModule,
    UsersModule,
    AssignmentsModule,
    PublicEventsModule,
  ],
})
export class AppModule {}
