import { Module } from '@nestjs/common';
import { PrismaModule } from '../prisma/prisma.module';
import { WalletLotsController } from './wallet-lots.controller';
import { WalletLotsService } from './wallet-lots.service';
import { WalletRechargeController } from './wallet-recharge.controller';
import { WalletRechargeService } from './wallet-recharge.service';

@Module({ imports: [PrismaModule], controllers: [WalletLotsController, WalletRechargeController], providers: [WalletLotsService, WalletRechargeService] })
export class WalletLotsModule {}
