import { Module } from '@nestjs/common';
import { WalletModule } from '../wallet/wallet.module';
import { CommerceController } from './commerce.controller';
import { CommerceService } from './commerce.service';

@Module({ imports: [WalletModule], controllers: [CommerceController], providers: [CommerceService] })
export class CommerceModule {}
