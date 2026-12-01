import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { ThrottlerModule } from '@nestjs/throttler';
import { PrismaModule } from './prisma/prisma.module';
import { StorageModule } from './storage/storage.module';
import { MailModule } from './mail/mail.module';
import { AuthModule } from './auth/auth.module';
import { HealthController } from './health.controller';

import { PublicEventsModule } from './public-events/public-events.module';
import { EventListingModule } from './event-listing/event-listing.module';
import { CheckoutModule } from './checkout/checkout.module';
import { TicketInvitationsModule } from './invitations/ticket-invitations.module';
import { AccessControlModule } from './access-control/access-control.module';
import { WalletLotsModule } from './wallet/wallet-lots.module';
import { HelperProductsModule } from './helper-products/helper-products.module';
import { SalesReportModule } from './sales-report/sales-report.module';
import { AuditModule } from './audit/audit.module';
import { WalletRefundModule } from './wallet/wallet-refund.module';
import { WalletWithdrawalModule } from './wallet/wallet-withdrawal.module';
import { OrganizerFinancialReportModule } from './organizer-financial-report/organizer-financial-report.module';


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
    EventListingModule,
    CheckoutModule,
    TicketInvitationsModule,
    AccessControlModule,
    WalletLotsModule,
    HelperProductsModule,
    SalesReportModule,
    AuditModule,
    WalletRefundModule,
    WalletWithdrawalModule,
    OrganizerFinancialReportModule,
  ],
})
export class AppModule {}
