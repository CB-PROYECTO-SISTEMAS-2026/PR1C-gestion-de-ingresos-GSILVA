import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module';
import { CheckoutController } from './checkout.controller';
import { CheckoutService } from './checkout.service';
import { PaymentReceiptController } from './payment-receipt.controller';
import { PaymentReceiptService } from './payment-receipt.service';
import { PaymentReviewController } from './payment-review.controller';
import { PaymentReviewService } from './payment-review.service';
import { MyTicketsController } from './my-tickets.controller';
import { MyTicketsService } from './my-tickets.service';

@Module({ imports: [AuthModule], controllers: [CheckoutController, PaymentReceiptController, PaymentReviewController, MyTicketsController], providers: [CheckoutService, PaymentReceiptService, PaymentReviewService, MyTicketsService] })
export class CheckoutModule {}
