import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module';
import { CheckoutController } from './checkout.controller';
import { CheckoutService } from './checkout.service';
import { PaymentReceiptController } from './payment-receipt.controller';
import { PaymentReceiptService } from './payment-receipt.service';
import { PaymentReviewController } from './payment-review.controller';
import { PaymentReviewService } from './payment-review.service';

@Module({ imports: [AuthModule], controllers: [CheckoutController, PaymentReceiptController, PaymentReviewController], providers: [CheckoutService, PaymentReceiptService, PaymentReviewService] })
export class CheckoutModule {}
