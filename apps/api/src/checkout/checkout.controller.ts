import { Body, Controller, Get, Param, Post, UploadedFile, UseGuards, UseInterceptors } from '@nestjs/common';
import { ApiBody, ApiConsumes, ApiCookieAuth, ApiTags } from '@nestjs/swagger';
import { FileInterceptor } from '@nestjs/platform-express';
import { Throttle } from '@nestjs/throttler';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { CurrentUser } from '../common/current-user.decorator';
import { EventManagementService, idOf } from '../event-management/event-management.service';
import { CreateOrderDto } from './checkout.dto';
import { receiptOptions } from '../storage/file-options';
import { CheckoutService } from './checkout.service';

@ApiTags('Compras y entradas')
@ApiCookieAuth('gi_session')
@UseGuards(JwtAuthGuard)
@Controller()
export class CheckoutController {
  constructor(private readonly checkout: CheckoutService, private readonly events: EventManagementService) {}
  @Get('events/:eventId/availability') availability(@Param('eventId') eventId: string) { return this.checkout.availability(idOf(eventId)); }
  @Post('orders/:orderId/invitations/resend') @Throttle({ default: { limit: 3, ttl: 3_600_000 } }) resend(@CurrentUser() user: any, @Param('orderId') orderId: string) { return this.checkout.resendInvitations(idOf(user.user.id), idOf(orderId)); }
  @Get('tickets/mine') tickets(@CurrentUser() user: any) { return this.checkout.myTickets(idOf(user.user.id)); }
  @Get('management/events/:eventId/pending-payments') pending(@CurrentUser() user: any, @Param('eventId') eventId: string) { return this.checkout.pending(user, idOf(eventId)); }
  @Post('management/events/:eventId/orders/:orderId/approve') approve(@CurrentUser() user: any, @Param('eventId') eventId: string, @Param('orderId') orderId: string) { return this.checkout.review(user, idOf(eventId), idOf(orderId), 'APPROVE'); }
  @Post('management/events/:eventId/orders/:orderId/reject') reject(@CurrentUser() user: any, @Param('eventId') eventId: string, @Param('orderId') orderId: string, @Body('reason') reason: string) { return this.checkout.review(user, idOf(eventId), idOf(orderId), 'REJECT', reason); }
  @Post('orders/:orderId/receipt') @UseInterceptors(FileInterceptor('file', receiptOptions)) @ApiConsumes('multipart/form-data') @ApiBody({ schema: { type: 'object', properties: { file: { type: 'string', format: 'binary' } } } }) receipt(@CurrentUser() user: any, @Param('orderId') orderId: string, @UploadedFile() file?: Express.Multer.File) { return this.checkout.receipt(idOf(user.user.id), idOf(orderId), file); }
  @Post('events/:eventId/orders') create(@CurrentUser() user: any, @Param('eventId') eventId: string, @Body() dto: CreateOrderDto) { return this.checkout.create(idOf(user.user.id), idOf(eventId), dto); }
}
