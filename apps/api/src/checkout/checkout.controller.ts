import { Body, Controller, Get, Param, Post, UseGuards } from '@nestjs/common';
import { ApiCookieAuth, ApiTags } from '@nestjs/swagger';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { CurrentUser } from '../common/current-user.decorator';
import { EventManagementService, idOf } from '../event-management/event-management.service';
import { CreateOrderDto } from './checkout.dto';
import { CheckoutService } from './checkout.service';

@ApiTags('Compras y entradas')
@ApiCookieAuth('gi_session')
@UseGuards(JwtAuthGuard)
@Controller()
export class CheckoutController {
  constructor(private readonly checkout: CheckoutService, private readonly events: EventManagementService) {}
  @Get('events/:eventId/availability') availability(@Param('eventId') eventId: string) { return this.checkout.availability(idOf(eventId)); }
  @Post('events/:eventId/orders') create(@CurrentUser() user: any, @Param('eventId') eventId: string, @Body() dto: CreateOrderDto) { return this.checkout.create(idOf(user.user.id), idOf(eventId), dto); }
}
