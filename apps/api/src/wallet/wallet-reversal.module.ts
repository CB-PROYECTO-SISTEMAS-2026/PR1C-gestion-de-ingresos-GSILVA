import { Module } from '@nestjs/common';
import { PrismaModule } from '../prisma/prisma.module';
import { WalletReversalController } from './wallet-reversal.controller';
import { WalletReversalService } from './wallet-reversal.service';

@Module({ imports: [PrismaModule], controllers: [WalletReversalController], providers: [WalletReversalService] })
export class WalletReversalModule {}
