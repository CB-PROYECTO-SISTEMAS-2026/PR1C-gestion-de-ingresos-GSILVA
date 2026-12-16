import { Body, Controller, Get, Param, Post, Query, UploadedFile, UseGuards, UseInterceptors } from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { ApiBody, ApiConsumes, ApiCookieAuth, ApiTags } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { CurrentUser } from '../common/current-user.decorator';
import { AttendeeOnly } from '../common/account-capabilities';
import { receiptOptions } from '../storage/file-options';
import { EventManagementService, idOf } from '../event-management/event-management.service';
import { CreateOrderDto } from './checkout.dto';
import { CheckoutService } from './checkout.service';

@ApiTags('Compras y entradas') @ApiCookieAuth('gi_session') @UseGuards(JwtAuthGuard) @Controller()
export class CheckoutController {
  constructor(private readonly checkout: CheckoutService, private readonly events: EventManagementService) {}
  @Get('events/:eventId/availability') @AttendeeOnly() availability(@Param('eventId') eventId: string) { return this.checkout.availability(idOf(eventId)); }
  @Post('events/:eventId/orders') @AttendeeOnly() create(@CurrentUser() user: any, @Param('eventId') eventId: string, @Body() dto: CreateOrderDto) { return this.checkout.create(idOf(user.user.id), idOf(eventId), dto); }
  @Get('orders/mine') @AttendeeOnly() mine(@CurrentUser() user: any) { return this.checkout.mine(idOf(user.user.id)); }
  @Get('tickets/mine') @AttendeeOnly() tickets(@CurrentUser() user: any) { return this.checkout.myTickets(idOf(user.user.id)); }
  @Get('orders/:orderId') @AttendeeOnly() get(@CurrentUser() user: any, @Param('orderId') orderId: string) { return this.checkout.get(idOf(user.user.id), idOf(orderId)); }
  @Post('orders/:orderId/cancel') @AttendeeOnly() cancel(@CurrentUser() user: any, @Param('orderId') orderId: string) { return this.checkout.cancel(idOf(user.user.id), idOf(orderId)); }
  @Post('orders/:orderId/invitations/resend') @AttendeeOnly() @Throttle({ default: { limit: 3, ttl: 3_600_000 } }) resend(@CurrentUser() user: any, @Param('orderId') orderId: string) { return this.checkout.resendInvitations(idOf(user.user.id), idOf(orderId)); }
  @Post('orders/:orderId/receipt') @AttendeeOnly() @UseInterceptors(FileInterceptor('file', receiptOptions)) @ApiConsumes('multipart/form-data')
  @ApiBody({ schema: { type: 'object', properties: { file: { type: 'string', format: 'binary' } } } })
  receipt(@CurrentUser() user: any, @Param('orderId') orderId: string, @UploadedFile() file?: Express.Multer.File) { return this.checkout.receipt(idOf(user.user.id), idOf(orderId), file); }
  @Get('management/payments') payments(@CurrentUser() user: any, @Query('status') status?: string, @Query('eventId') eventId?: string) { return this.checkout.payments(user, { status, eventId: eventId ? idOf(eventId) : undefined }); }
  @Get('management/events/:eventId/pending-payments') pending(@CurrentUser() user: any, @Param('eventId') eventId: string) { return this.checkout.pending(user, idOf(eventId)); }
  @Get('management/events/:eventId/orders/:orderId') adminOrder(@CurrentUser() user: any, @Param('eventId') eventId: string, @Param('orderId') orderId: string) { this.events.assertAdmin(user); return this.checkout.get(idOf(user.user.id), idOf(orderId), idOf(eventId)); }
  @Post('management/events/:eventId/orders/:orderId/approve') approve(@CurrentUser() user: any, @Param('eventId') eventId: string, @Param('orderId') orderId: string) { return this.checkout.review(user, idOf(eventId), idOf(orderId), 'APPROVE'); }
  @Post('management/events/:eventId/orders/:orderId/reject') reject(@CurrentUser() user: any, @Param('eventId') eventId: string, @Param('orderId') orderId: string, @Body('reason') reason: string) { return this.checkout.review(user, idOf(eventId), idOf(orderId), 'REJECT', reason); }
}
