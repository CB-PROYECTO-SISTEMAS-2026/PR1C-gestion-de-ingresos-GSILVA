import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module';
import { WalletRefundController } from './wallet-refund.controller';
import { WalletRefundService } from './wallet-refund.service';

@Module({ imports: [AuthModule], controllers: [WalletRefundController], providers: [WalletRefundService] })
export class WalletRefundModule {}
