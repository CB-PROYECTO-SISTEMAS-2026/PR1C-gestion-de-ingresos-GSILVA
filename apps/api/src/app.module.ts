import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { ThrottlerModule } from '@nestjs/throttler';
import { PrismaModule } from './prisma/prisma.module';
import { StorageModule } from './storage/storage.module';
import { MailModule } from './mail/mail.module';
import { AuthModule } from './auth/auth.module';
import { HealthController } from './health.controller';

import { PublicEventsModule } from './public-events/public-events.module';
import { EventManagementModule } from './event-management/event-management.module';
import { AccessHistoryModule } from './access-history/access-history.module';
import { WalletModule } from './wallet/wallet.module';
import { WalletExpirationModule } from './wallet/wallet-expiration.module';
<<<<<<< HEAD
import { NotificationsModule } from './notifications/notifications.module';
import { OrganizerDashboardModule } from './organizer-dashboard/organizer-dashboard.module';


@Module({
  controllers: [HealthController],
  imports: [
    ConfigModule.forRoot({ isGlobal: true, envFilePath: ['.env', '../../.env'] }),
    ThrottlerModule.forRoot([{ ttl: 60_000, limit: 120 }]),
    PrismaModule,
    StorageModule,
    MailModule,
    AuthModule,

    PublicEventsModule,
    EventManagementModule,
    AccessHistoryModule,
    WalletModule,
    WalletExpirationModule,
<<<<<<< HEAD
    NotificationsModule,
    OrganizerDashboardModule,
  ],
})
export class AppModule {}
