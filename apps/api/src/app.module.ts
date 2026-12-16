import { Module } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import { ConfigModule } from '@nestjs/config';
import { ThrottlerGuard, ThrottlerModule } from '@nestjs/throttler';
import { PrismaModule } from './prisma/prisma.module';
import { StorageModule } from './storage/storage.module';
import { MailModule } from './mail/mail.module';
import { AuthModule } from './auth/auth.module';
import { UsersModule } from './users/users.module';
import { AssignmentsModule } from './assignments/assignments.module';
import { PublicEventsModule } from './public-events/public-events.module';
import { EventManagementModule } from './event-management/event-management.module';
import { CheckoutModule } from './checkout/checkout.module';
import { HealthController } from './health.controller';
import { CredentialsModule } from './credentials/credentials.module';
import { AccessControlModule } from './access-control/access-control.module';
import { AuditModule } from './audit/audit.module';
import { WalletModule } from './wallet/wallet.module';
import { BusinessModule } from './business/business.module';
import { CommerceModule } from './commerce/commerce.module';
import { SupportModule } from './support/support.module';
import { InvitationsModule } from './invitations/invitations.module';
import { CashModule } from './cash/cash.module';
import { SettlementsModule } from './settlements/settlements.module';
import { ReportsModule } from './reports/reports.module';

@Module({
  controllers: [HealthController],
  providers: [{ provide: APP_GUARD, useClass: ThrottlerGuard }],
  imports: [
    ConfigModule.forRoot({ isGlobal: true, envFilePath: ['.env', '../../.env'] }),
    ThrottlerModule.forRoot([{ ttl: 60_000, limit: 120 }]),
    PrismaModule,
    StorageModule,
    MailModule,
    AuthModule,
    UsersModule,
    AssignmentsModule,
    PublicEventsModule,
    EventManagementModule,
    CheckoutModule,
    CredentialsModule,
    AccessControlModule,
    AuditModule,
    WalletModule,
    BusinessModule,
    CommerceModule,
    SupportModule,
    InvitationsModule,
    CashModule,
    SettlementsModule,
    ReportsModule,
  ],
})
export class AppModule {}
