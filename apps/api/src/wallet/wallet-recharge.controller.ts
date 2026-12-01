import { Body, Controller, Param, ParseIntPipe, Post, UseGuards } from '@nestjs/common';
import { ApiCookieAuth, ApiTags } from '@nestjs/swagger';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { CurrentUser } from '../common/current-user.decorator';
import { WalletRechargeDto } from './wallet-recharge.dto';
import { WalletRechargeService } from './wallet-recharge.service';

@ApiTags('Billetera') @ApiCookieAuth('gi_session') @UseGuards(JwtAuthGuard)
@Controller('recharger/events/:eventId')
export class WalletRechargeController {
  constructor(private readonly rechargeService: WalletRechargeService) {}
  @Post('recharge') recharge(@CurrentUser() session: any, @Param('eventId', ParseIntPipe) eventId: number, @Body() dto: WalletRechargeDto) { return this.rechargeService.recharge(session, BigInt(eventId), dto); }
}
