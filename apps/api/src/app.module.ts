import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { ThrottlerModule } from '@nestjs/throttler';
import { PrismaModule } from './prisma/prisma.module';
import { StorageModule } from './storage/storage.module';
import { MailModule } from './mail/mail.module';
import { AuthModule } from './auth/auth.module';
import { HealthController } from './health.controller';

import { PublicEventsModule } from './public-events/public-events.module';
import { AccessModeModule } from './access-mode/access-mode.module';
import { QrBatchesModule } from './qr-batches/qr-batches.module';
import { WalletHistoryModule } from './wallet/wallet-history.module';
import { WalletReversalModule } from './wallet/wallet-reversal.module';
import { BusinessProductsModule } from './business-products/business-products.module';
import { SalesModule } from './sales/sales.module';
import { WalletExpirationModule } from './wallet/wallet-expiration.module';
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
    AccessModeModule,
    QrBatchesModule,
    WalletHistoryModule,
    WalletReversalModule,
    BusinessProductsModule,
    SalesModule,
    WalletExpirationModule,
    OrganizerDashboardModule,
  ],
})
export class AppModule {}
