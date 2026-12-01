import { Controller, Get, Param, ParseIntPipe, Post, UseGuards } from '@nestjs/common';
import { ApiCookieAuth, ApiTags } from '@nestjs/swagger';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { CurrentUser } from '../common/current-user.decorator';
import { WalletReversalService } from './wallet-reversal.service';

@ApiTags('Billetera') @ApiCookieAuth('gi_session') @UseGuards(JwtAuthGuard)
@Controller('recharger/events/:eventId/recharges')
export class WalletReversalController {
  constructor(private readonly reversals: WalletReversalService) {}
  @Get() recent(@CurrentUser() session: any, @Param('eventId', ParseIntPipe) eventId: number) { return this.reversals.recent(session, BigInt(eventId)); }
  @Post(':transactionId/reverse') reverse(@CurrentUser() session: any, @Param('eventId', ParseIntPipe) eventId: number, @Param('transactionId', ParseIntPipe) transactionId: number) { return this.reversals.reverse(session, BigInt(eventId), BigInt(transactionId)); }
}
