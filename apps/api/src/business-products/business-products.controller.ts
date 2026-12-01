import { Body, Controller, Delete, Get, Param, ParseIntPipe, Patch, Post, UseGuards } from '@nestjs/common';
import { ApiCookieAuth, ApiTags } from '@nestjs/swagger';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { CurrentUser } from '../common/current-user.decorator';
import { CreateProductDto, ProductDto } from './product.dto';
import { BusinessProductsService } from './business-products.service';

@ApiTags('Productos de negocio') @ApiCookieAuth('gi_session') @UseGuards(JwtAuthGuard)
@Controller('business/events/:eventId/products')
export class BusinessProductsController {
  constructor(private readonly products: BusinessProductsService) {}
  @Get() list(@CurrentUser() session: any, @Param('eventId', ParseIntPipe) eventId: number) { return this.products.list(session, BigInt(eventId)); }
  @Post() create(@CurrentUser() session: any, @Param('eventId', ParseIntPipe) eventId: number, @Body() dto: CreateProductDto) { return this.products.create(session, BigInt(eventId), dto); }
  @Patch(':productId') update(@CurrentUser() session: any, @Param('eventId', ParseIntPipe) eventId: number, @Param('productId', ParseIntPipe) productId: number, @Body() dto: ProductDto) { return this.products.update(session, BigInt(eventId), BigInt(productId), dto); }
  @Delete(':productId') remove(@CurrentUser() session: any, @Param('eventId', ParseIntPipe) eventId: number, @Param('productId', ParseIntPipe) productId: number) { return this.products.remove(session, BigInt(eventId), BigInt(productId)); }
}
