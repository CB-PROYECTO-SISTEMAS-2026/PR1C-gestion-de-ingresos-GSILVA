import { Module } from '@nestjs/common';
import { WalletController } from './wallet.controller';
import { WalletService } from './wallet.service';
import { WalletExpirationService } from './wallet-expiration.service';

@Module({ controllers: [WalletController], providers: [WalletService, WalletExpirationService], exports: [WalletService, WalletExpirationService] })
export class WalletModule {}
