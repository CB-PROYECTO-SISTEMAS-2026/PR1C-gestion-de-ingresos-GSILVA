import { Module } from '@nestjs/common';
import { PrismaModule } from '../prisma/prisma.module';
import { WalletExpirationService } from './wallet-expiration.service';

@Module({ imports: [PrismaModule], providers: [WalletExpirationService] })
export class WalletExpirationModule {}
