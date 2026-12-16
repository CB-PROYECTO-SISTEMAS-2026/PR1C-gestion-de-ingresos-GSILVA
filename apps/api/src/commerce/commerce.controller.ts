import { Body, Controller, Get, HttpCode, Param, Post, Query, Res, UseGuards } from '@nestjs/common';
import { ApiCookieAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import type { Response } from 'express';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { CurrentUser } from '../common/current-user.decorator';
import { idOf } from '../event-management/event-management.service';
import { CredentialPreviewDto, RefundDto, SaleDto } from './commerce.dto';
import { CommerceService } from './commerce.service';

@ApiTags('Ventas y devoluciones')
@ApiCookieAuth('gi_session')
@UseGuards(JwtAuthGuard)
@Controller()
export class CommerceController {
  constructor(private readonly commerce: CommerceService) {}
  private noStore(response: Response) { response.setHeader('Cache-Control', 'no-store'); }

  @Get('commerce/stores') @ApiOperation({ summary: 'Tiendas asignadas al ayudante' })
  stores(@CurrentUser() session: any) { return this.commerce.stores(session); }

  @Get('commerce/events/:eventId/stores/:storeId/products') @ApiOperation({ summary: 'Catálogo vendible de la tienda' })
  products(@CurrentUser() session: any, @Param('eventId') eventId: string, @Param('storeId') storeId: string) { return this.commerce.products(session, idOf(eventId), idOf(storeId)); }

  @Post('commerce/events/:eventId/stores/:storeId/preview') @HttpCode(200) @ApiOperation({ summary: 'Resolver QR, foto, saldo y carrito recalculado' })
  previewSale(@CurrentUser() session: any, @Param('eventId') eventId: string, @Param('storeId') storeId: string, @Body() dto: SaleDto, @Res({ passthrough: true }) response: Response) {
    this.noStore(response);
    return this.commerce.previewSale(session, idOf(eventId), idOf(storeId), dto.token, dto.lines);
  }

  @Post('commerce/events/:eventId/stores/:storeId/sales') @ApiOperation({ summary: 'Confirmar compra atómica con clave idempotente' })
  sale(@CurrentUser() session: any, @Param('eventId') eventId: string, @Param('storeId') storeId: string, @Body() dto: SaleDto, @Res({ passthrough: true }) response: Response) {
    this.noStore(response);
    return this.commerce.sale(session, idOf(eventId), idOf(storeId), dto);
  }

  @Get('commerce/events/:eventId/stores/:storeId/my-sales') @ApiOperation({ summary: 'Últimas ventas del ayudante en su tienda' })
  mySales(@CurrentUser() session: any, @Param('eventId') eventId: string, @Param('storeId') storeId: string) { return this.commerce.helperSales(session, idOf(eventId), idOf(storeId)); }

  @Get('business/events/:eventId/businesses/:businessId/sales')@ApiOperation({ summary: 'Últimas 100 ventas del negocio sin datos personales del comprador' })
  sales(@CurrentUser() session: any, @Param('eventId') eventId: string, @Param('businessId') businessId: string, @Query('storeId') storeId?: string) { return this.commerce.businessSales(session, idOf(eventId), idOf(businessId), storeId ? idOf(storeId) : undefined); }

  @Get('business/events/:eventId/businesses/:businessId/sales/metrics') @ApiOperation({ summary: 'Métricas agrupadas por tienda, ayudante y producto' })
  metrics(@CurrentUser() session: any, @Param('eventId') eventId: string, @Param('businessId') businessId: string, @Query('storeId') storeId?: string) { return this.commerce.metrics(session, idOf(eventId), idOf(businessId), storeId ? idOf(storeId) : undefined); }

  @Post('refunds/events/:eventId/preview') @HttpCode(200) @ApiOperation({ summary: 'Resolver QR, foto y saldo disponible para devolución presencial' })
  previewRefund(@CurrentUser() session: any, @Param('eventId') eventId: string, @Body() dto: CredentialPreviewDto, @Res({ passthrough: true }) response: Response) {
    this.noStore(response);
    return this.commerce.previewRefund(session, idOf(eventId), dto.token);
  }

  @Post('refunds/events/:eventId') @ApiOperation({ summary: 'Registrar entrega presencial de dinero y descontar puntos' })
  refund(@CurrentUser() session: any, @Param('eventId') eventId: string, @Body() dto: RefundDto, @Res({ passthrough: true }) response: Response) {
    this.noStore(response);
    return this.commerce.refund(session, idOf(eventId), dto);
  }

  @Post('refunds/events/:eventId/:transactionId/reverse') @ApiOperation({ summary: 'Revertir devolución propia dentro de 30 segundos' })
  reverseRefund(@CurrentUser() session: any, @Param('eventId') eventId: string, @Param('transactionId') transactionId: string, @Res({ passthrough: true }) response: Response) {
    this.noStore(response);
    return this.commerce.reverseRefund(session, idOf(eventId), idOf(transactionId));
  }
}
