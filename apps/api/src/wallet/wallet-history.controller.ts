import { Controller, Get, UseGuards } from '@nestjs/common';
import { ApiCookieAuth, ApiTags } from '@nestjs/swagger';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { CurrentUser } from '../common/current-user.decorator';
import { WalletHistoryService } from './wallet-history.service';

@ApiTags('Billetera')
@ApiCookieAuth('gi_session')
@UseGuards(JwtAuthGuard)
@Controller('wallet/me')
export class WalletHistoryController {
  constructor(private readonly history: WalletHistoryService) {}

  @Get()
  mine(@CurrentUser() session: any) { return this.history.mine(session); }
}
