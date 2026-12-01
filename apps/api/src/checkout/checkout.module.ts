import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module';
import { CheckoutController } from './checkout.controller';
import { CheckoutService } from './checkout.service';
import { PaymentReceiptController } from './payment-receipt.controller';
import { PaymentReceiptService } from './payment-receipt.service';

@Module({ imports: [AuthModule], controllers: [CheckoutController, PaymentReceiptController], providers: [CheckoutService, PaymentReceiptService] })
export class CheckoutModule {}
