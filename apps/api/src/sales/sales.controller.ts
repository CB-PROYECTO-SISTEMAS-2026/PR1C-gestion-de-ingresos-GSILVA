import { Body, Controller, Get, Param, ParseIntPipe, Post, UseGuards } from '@nestjs/common';
import { ApiCookieAuth, ApiTags } from '@nestjs/swagger';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { CurrentUser } from '../common/current-user.decorator';
import { ConfirmSaleDto, SalePreviewDto } from './sale.dto';
import { SalesService } from './sales.service';

@ApiTags('Ventas por QR') @ApiCookieAuth('gi_session') @UseGuards(JwtAuthGuard)
@Controller('business/events/:eventId/sales')
export class SalesController {
  constructor(private readonly sales: SalesService) {}
  @Get('stores') stores(@CurrentUser() session: any, @Param('eventId', ParseIntPipe) eventId: number) { return this.sales.stores(session, BigInt(eventId)); }
  @Get('stores/:storeId/products') products(@CurrentUser() session: any, @Param('eventId', ParseIntPipe) eventId: number, @Param('storeId', ParseIntPipe) storeId: number) { return this.sales.products(session, BigInt(eventId), BigInt(storeId)); }
  @Post('preview') preview(@CurrentUser() session: any, @Param('eventId', ParseIntPipe) eventId: number, @Body() dto: SalePreviewDto) { return this.sales.preview(session, BigInt(eventId), dto); }
  @Post('confirm') confirm(@CurrentUser() session: any, @Param('eventId', ParseIntPipe) eventId: number, @Body() dto: ConfirmSaleDto) { return this.sales.confirm(session, BigInt(eventId), dto); }
}
