import { Module } from '@nestjs/common';
import { PrismaModule } from '../prisma/prisma.module';
import { WalletWithdrawalController } from './wallet-withdrawal.controller';
import { WalletWithdrawalService } from './wallet-withdrawal.service';

@Module({ imports: [PrismaModule], controllers: [WalletWithdrawalController], providers: [WalletWithdrawalService] })
export class WalletWithdrawalModule {}
