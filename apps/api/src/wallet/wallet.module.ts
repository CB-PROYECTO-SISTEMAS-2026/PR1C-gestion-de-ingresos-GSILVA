import { Module } from '@nestjs/common';
import { WalletLedgerService } from './wallet-ledger.service';
import { AuthModule } from '../auth/auth.module';
import { WalletAdjustmentController } from './wallet-adjustment.controller';

@Module({ imports: [AuthModule], controllers: [WalletAdjustmentController], providers: [WalletLedgerService], exports: [WalletLedgerService] })
export class WalletModule {}
