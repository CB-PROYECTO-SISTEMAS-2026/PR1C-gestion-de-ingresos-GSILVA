import { Controller, Get, Param, ParseIntPipe, UseGuards } from '@nestjs/common';
import { ApiCookieAuth, ApiTags } from '@nestjs/swagger';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { CurrentUser } from '../common/current-user.decorator';
import { HelperProductsService } from './helper-products.service';

@ApiTags('Productos de tienda') @ApiCookieAuth('gi_session') @UseGuards(JwtAuthGuard)
@Controller('helper/events/:eventId/products')
export class HelperProductsController {
  constructor(private readonly products: HelperProductsService) {}
  @Get() list(@CurrentUser() session: any, @Param('eventId', ParseIntPipe) eventId: number) { return this.products.list(session, BigInt(eventId)); }
}
