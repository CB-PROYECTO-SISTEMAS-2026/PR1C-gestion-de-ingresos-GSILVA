import { Body, Controller, Get, Param, ParseIntPipe, Post, UseGuards } from '@nestjs/common';
import { ApiCookieAuth, ApiTags } from '@nestjs/swagger';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { CurrentUser } from '../common/current-user.decorator';
import { CreateOrderDto } from './checkout.dto';
import { CheckoutService } from './checkout.service';

@ApiTags('Compra de entradas')
@Controller('checkout/events')
export class CheckoutController {
  constructor(private readonly checkout: CheckoutService) {}

  @Get(':eventId/availability')
  availability(@Param('eventId', ParseIntPipe) eventId: number) { return this.checkout.availability(BigInt(eventId)); }

  @Post(':eventId/orders')
  @ApiCookieAuth('gi_session')
  @UseGuards(JwtAuthGuard)
  create(@CurrentUser() session: any, @Param('eventId', ParseIntPipe) eventId: number, @Body() dto: CreateOrderDto) {
    return this.checkout.create(BigInt(session.user.id), BigInt(eventId), dto);
  }
}
