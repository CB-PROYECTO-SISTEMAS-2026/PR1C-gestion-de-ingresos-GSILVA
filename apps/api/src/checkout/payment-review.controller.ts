import { Body, Controller, Get, Param, ParseIntPipe, Post, UseGuards } from '@nestjs/common';
import { ApiCookieAuth, ApiTags } from '@nestjs/swagger';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { CurrentUser } from '../common/current-user.decorator';
import { PaymentReviewService } from './payment-review.service';
import { ReviewPaymentDto } from './payment-review.dto';

@ApiTags('Revisión de pagos') @ApiCookieAuth('gi_session') @UseGuards(JwtAuthGuard)
@Controller('management/payment-orders')
export class PaymentReviewController {
  constructor(private readonly reviews: PaymentReviewService) {}

  @Get() list(@CurrentUser() session: any) { return this.reviews.list(session); }

  @Post(':orderId/review') review(@CurrentUser() session: any, @Param('orderId', ParseIntPipe) orderId: number, @Body() dto: ReviewPaymentDto) {
    return this.reviews.review(session, BigInt(orderId), dto);
  }
}
