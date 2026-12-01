import { Body, Controller, Get, Post, UseGuards } from '@nestjs/common';
import { ApiCookieAuth, ApiTags } from '@nestjs/swagger';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { CurrentUser } from '../common/current-user.decorator';
import { WithdrawalDto } from './withdrawal.dto';
import { WalletWithdrawalService } from './wallet-withdrawal.service';

@ApiTags('Retiros de billetera') @ApiCookieAuth('gi_session') @UseGuards(JwtAuthGuard)
@Controller('wallet/withdrawals')
export class WalletWithdrawalController {
  constructor(private readonly withdrawals: WalletWithdrawalService) {}
  @Get('me') mine(@CurrentUser() session: any) { return this.withdrawals.mine(session); }
  @Post() request(@CurrentUser() session: any, @Body() dto: WithdrawalDto) { return this.withdrawals.request(session, BigInt(dto.eventId), dto.method); }
}
