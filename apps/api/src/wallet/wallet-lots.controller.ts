import { Controller, Get, Query, UseGuards } from '@nestjs/common';
import { ApiCookieAuth, ApiTags } from '@nestjs/swagger';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { CurrentUser } from '../common/current-user.decorator';
import { WalletLotsService } from './wallet-lots.service';

@ApiTags('Billetera')
@ApiCookieAuth('gi_session')
@UseGuards(JwtAuthGuard)
@Controller('wallet/me/lots')
export class WalletLotsController {
  constructor(private readonly walletLots: WalletLotsService) {}

  @Get()
  mine(@CurrentUser() session: any, @Query('originEventId') originEventId?: string) {
    return this.walletLots.mine(session, originEventId);
  }
}
