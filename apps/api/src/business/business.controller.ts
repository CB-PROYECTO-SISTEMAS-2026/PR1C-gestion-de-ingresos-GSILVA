import { Body, Controller, Delete, Get, Param, Patch, Post, Query, UseGuards } from '@nestjs/common';
import { ApiCookieAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { CurrentUser } from '../common/current-user.decorator';
import { idOf } from '../event-management/event-management.service';
import { BusinessService } from './business.service';
import { HelperDto, InventorySettingsDto, MoveHelperDto, ProductDto, ProductUpdateDto, StockMovementDto, StoreDto, UpdateStoreDto, StoreProductDto } from './business.dto';

@ApiTags('Negocios, productos y ayudantes')
@ApiCookieAuth('gi_session')
@UseGuards(JwtAuthGuard)
@Controller('business/events/:eventId')
export class BusinessController {
  constructor(private readonly business: BusinessService) {}

  @Get('businesses') @ApiOperation({ summary: 'Negocios y tiendas del usuario en el evento actual' })
  businesses(@CurrentUser() session: any, @Param('eventId') eventId: string) { return this.business.businesses(session, idOf(eventId)); }

  @Post('businesses/:businessId/stores')
  createStore(@CurrentUser() session: any, @Param('eventId') eventId: string, @Param('businessId') businessId: string, @Body() dto: StoreDto) { return this.business.createStore(session, idOf(eventId), idOf(businessId), dto); }

  @Patch('businesses/:businessId/stores/:storeId')
  updateStore(@CurrentUser() session: any, @Param('eventId') eventId: string, @Param('businessId') businessId: string, @Param('storeId') storeId: string, @Body() dto: UpdateStoreDto) { return this.business.updateStore(session, idOf(eventId), idOf(businessId), idOf(storeId), dto); }

  @Patch('businesses/:businessId/stores/:storeId/products/:productId')
  storeProduct(@CurrentUser() session: any, @Param('eventId') eventId: string, @Param('businessId') businessId: string, @Param('storeId') storeId: string, @Param('productId') productId: string, @Body() dto: StoreProductDto) { return this.business.storeProduct(session, idOf(eventId), idOf(businessId), idOf(storeId), idOf(productId), dto); }

  @Get('businesses/:businessId/products')
  products(@CurrentUser() session: any, @Param('eventId') eventId: string, @Param('businessId') businessId: string) { return this.business.products(session, idOf(eventId), idOf(businessId)); }

  @Post('businesses/:businessId/products')
  createProduct(@CurrentUser() session: any, @Param('eventId') eventId: string, @Param('businessId') businessId: string, @Body() dto: ProductDto) { return this.business.createProduct(session, idOf(eventId), idOf(businessId), dto); }

  @Patch('businesses/:businessId/products/:productId')
  updateProduct(@CurrentUser() session: any, @Param('eventId') eventId: string, @Param('businessId') businessId: string, @Param('productId') productId: string, @Body() dto: ProductUpdateDto) { return this.business.updateProduct(session, idOf(eventId), idOf(businessId), idOf(productId), dto); }

  @Get('businesses/:businessId/overview') @ApiOperation({ summary: 'Panel del negocio: ventas, alertas de stock, tiendas, ayudantes y liquidación' })
  overview(@CurrentUser() session: any, @Param('eventId') eventId: string, @Param('businessId') businessId: string) { return this.business.overview(session, idOf(eventId), idOf(businessId)); }

  @Get('businesses/:businessId/inventory') @ApiOperation({ summary: 'Stock por tienda y producto con estado' })
  inventory(@CurrentUser() session: any, @Param('eventId') eventId: string, @Param('businessId') businessId: string) { return this.business.inventory(session, idOf(eventId), idOf(businessId)); }

  @Post('businesses/:businessId/stores/:storeId/products/:productId/stock') @ApiOperation({ summary: 'Reponer, ajustar o corregir stock con historial' })
  moveStock(@CurrentUser() session: any, @Param('eventId') eventId: string, @Param('businessId') businessId: string, @Param('storeId') storeId: string, @Param('productId') productId: string, @Body() dto: StockMovementDto) { return this.business.moveStock(session, idOf(eventId), idOf(businessId), idOf(storeId), idOf(productId), dto); }

  @Patch('businesses/:businessId/stores/:storeId/products/:productId/stock') @ApiOperation({ summary: 'Umbral de stock bajo y activación del control' })
  updateInventory(@CurrentUser() session: any, @Param('eventId') eventId: string, @Param('businessId') businessId: string, @Param('storeId') storeId: string, @Param('productId') productId: string, @Body() dto: InventorySettingsDto) { return this.business.updateInventory(session, idOf(eventId), idOf(businessId), idOf(storeId), idOf(productId), dto); }

  @Get('businesses/:businessId/inventory/:inventoryId/movements')
  movements(@CurrentUser() session: any, @Param('eventId') eventId: string, @Param('businessId') businessId: string, @Param('inventoryId') inventoryId: string) { return this.business.stockMovements(session, idOf(eventId), idOf(businessId), idOf(inventoryId)); }

  @Get('businesses/:businessId/helpers')
  helpers(@CurrentUser() session: any, @Param('eventId') eventId: string, @Param('businessId') businessId: string) { return this.business.helpers(session, idOf(eventId), idOf(businessId)); }

  @Get('businesses/:businessId/helper-candidates')
  candidates(@CurrentUser() session: any, @Param('eventId') eventId: string, @Param('businessId') businessId: string, @Query('q') query: string) { return this.business.candidates(session, idOf(eventId), idOf(businessId), query); }

  @Post('businesses/:businessId/helpers')
  assign(@CurrentUser() session: any, @Param('eventId') eventId: string, @Param('businessId') businessId: string, @Body() dto: HelperDto) { return this.business.assignHelper(session, idOf(eventId), idOf(businessId), dto); }

  @Patch('businesses/:businessId/helpers/:assignmentId/move')
  move(@CurrentUser() session: any, @Param('eventId') eventId: string, @Param('businessId') businessId: string, @Param('assignmentId') assignmentId: string, @Body() dto: MoveHelperDto) { return this.business.moveHelper(session, idOf(eventId), idOf(businessId), idOf(assignmentId), idOf(dto.storeId)); }

  @Delete('businesses/:businessId/helpers/:assignmentId')
  deactivate(@CurrentUser() session: any, @Param('eventId') eventId: string, @Param('businessId') businessId: string, @Param('assignmentId') assignmentId: string) { return this.business.deactivateHelper(session, idOf(eventId), idOf(businessId), idOf(assignmentId)); }
}
