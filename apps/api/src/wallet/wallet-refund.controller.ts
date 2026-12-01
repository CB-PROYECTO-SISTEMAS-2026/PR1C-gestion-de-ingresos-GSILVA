import { BadRequestException, Body, Controller, Param, Post, UseGuards } from '@nestjs/common';
import { ApiCookieAuth, ApiTags } from '@nestjs/swagger';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { CurrentUser } from '../common/current-user.decorator';
import { Roles } from '../common/roles.decorator';
import { RolesGuard } from '../common/roles.guard';
import { RefundCredentialDto } from './refund.dto';
import { RefundReverseDto } from './refund-reverse.dto';
import { WalletRefundService } from './wallet-refund.service';

@ApiTags('Devoluciones de billetera') @ApiCookieAuth('gi_session')
@UseGuards(JwtAuthGuard, RolesGuard) @Roles('REFUND_OPERATOR')
@Controller('wallet/refunds')
export class WalletRefundController {
  constructor(private readonly refunds: WalletRefundService) {}

  @Post('preview') preview(@CurrentUser() session: any, @Body() dto: RefundCredentialDto) {
    return this.refunds.preview(session, dto.credential);
  }

  @Post() refund(@CurrentUser() session: any, @Body() dto: RefundCredentialDto) {
    return this.refunds.refund(session, dto.credential);
  }

  @Post('transactions/:transactionId/reverse') reverse(@CurrentUser() session: any, @Param('transactionId') transactionId: string, @Body() dto: RefundReverseDto) {
    if (!/^\d+$/.test(transactionId)) throw new BadRequestException('Movimiento inválido.');
    return this.refunds.reverse(session, BigInt(transactionId), dto.cashReceivedBack);
  }
}
