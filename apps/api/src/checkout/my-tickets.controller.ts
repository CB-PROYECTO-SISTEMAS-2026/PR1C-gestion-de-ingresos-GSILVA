import { Controller, Get, UseGuards } from '@nestjs/common';
import { ApiCookieAuth, ApiTags } from '@nestjs/swagger';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { CurrentUser } from '../common/current-user.decorator';
import { MyTicketsService } from './my-tickets.service';

@ApiTags('Mis entradas') @ApiCookieAuth('gi_session') @UseGuards(JwtAuthGuard) @Controller('checkout/my-tickets')
export class MyTicketsController {
  constructor(private readonly tickets: MyTicketsService) {}
  @Get() list(@CurrentUser() session: any) { return this.tickets.list(BigInt(session.user.id)); }
}
