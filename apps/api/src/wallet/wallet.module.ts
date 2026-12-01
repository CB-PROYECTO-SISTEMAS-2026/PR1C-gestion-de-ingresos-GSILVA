import { Module } from '@nestjs/common';
import { WalletLedgerService } from './wallet-ledger.service';
import { AuthModule } from '../auth/auth.module';
import { WalletAdjustmentController } from './wallet-adjustment.controller';
import { WalletRefundController } from './wallet-refund.controller';
import { WalletRefundService } from './wallet-refund.service';

@Module({ imports: [AuthModule], controllers: [WalletAdjustmentController, WalletRefundController], providers: [WalletLedgerService, WalletRefundService], exports: [WalletLedgerService] })
export class WalletModule {}
