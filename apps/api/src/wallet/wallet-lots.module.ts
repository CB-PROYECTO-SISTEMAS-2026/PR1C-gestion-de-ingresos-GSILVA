import { Module } from '@nestjs/common';
import { PrismaModule } from '../prisma/prisma.module';
import { WalletLotsController } from './wallet-lots.controller';
import { WalletLotsService } from './wallet-lots.service';

@Module({ imports: [PrismaModule], controllers: [WalletLotsController], providers: [WalletLotsService] })
export class WalletLotsModule {}
