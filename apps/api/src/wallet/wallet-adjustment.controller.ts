import { Body, Controller, Post, UseGuards } from '@nestjs/common';
import { ApiCookieAuth, ApiTags } from '@nestjs/swagger';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { CurrentUser } from '../common/current-user.decorator';
import { Roles } from '../common/roles.decorator';
import { RolesGuard } from '../common/roles.guard';
import { WalletAdjustmentDto } from './wallet-adjustment.dto';
import { WalletLedgerService } from './wallet-ledger.service';

@ApiTags('Billetera') @ApiCookieAuth('gi_session') @UseGuards(JwtAuthGuard, RolesGuard) @Roles('ADMIN')
@Controller('admin/wallet/adjustments')
export class WalletAdjustmentController {
  constructor(private readonly ledger: WalletLedgerService) {}
  @Post() adjust(@CurrentUser() session: any, @Body() dto: WalletAdjustmentDto) { return this.ledger.adjust({ userId: BigInt(dto.userId), amount: dto.amount, direction: dto.direction, operatorId: BigInt(session.user.id), reason: dto.reason }); }
}
