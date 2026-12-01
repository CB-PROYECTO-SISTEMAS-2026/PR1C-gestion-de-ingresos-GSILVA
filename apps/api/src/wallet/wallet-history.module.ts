import { Module } from '@nestjs/common';
import { PrismaModule } from '../prisma/prisma.module';
import { WalletHistoryController } from './wallet-history.controller';
import { WalletHistoryService } from './wallet-history.service';

@Module({ imports: [PrismaModule], controllers: [WalletHistoryController], providers: [WalletHistoryService] })
export class WalletHistoryModule {}
