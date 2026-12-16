import { Body, Controller, ForbiddenException, Get, HttpCode, Param, Post, Query, Res, UseGuards } from '@nestjs/common';
import { ApiCookieAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import type { Response } from 'express';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { CurrentUser } from '../common/current-user.decorator';
import { AttendeeModulesGuard } from '../common/account-capabilities';
import { idOf } from '../event-management/event-management.service';
import { AdjustmentDto, RechargeDto, ResolveCredentialDto } from './wallet.dto';
import { WalletService } from './wallet.service';
import { WalletExpirationService } from './wallet-expiration.service';

@ApiTags('Billetera y recargas')
@ApiCookieAuth('gi_session')
@UseGuards(JwtAuthGuard)
@Controller()
export class WalletController {
  constructor(private readonly wallet: WalletService, private readonly expiration: WalletExpirationService) {}

  private noStore(response: Response) { response.setHeader('Cache-Control', 'no-store'); }

  @Get('wallet/me') @UseGuards(AttendeeModulesGuard) @ApiOperation({ summary: 'Billeteras propias, una por evento' })
  mine(@CurrentUser() session: any, @Res({ passthrough: true }) response: Response) {
    this.noStore(response);
    return this.wallet.mine(idOf(session.user.id));
  }

  @Get('wallet/me/transactions') @UseGuards(AttendeeModulesGuard) @ApiOperation({ summary: 'Historial propio (opcionalmente de un evento), paginado por id' })
  transactions(@CurrentUser() session: any, @Query('eventId') eventId: string | undefined, @Query('before') before: string | undefined, @Res({ passthrough: true }) response: Response) {
    this.noStore(response);
    return this.wallet.transactions(idOf(session.user.id), eventId ? idOf(eventId) : undefined, before ? idOf(before) : undefined);
  }

  @Post('recharges/events/:eventId/resolve') @HttpCode(200) @ApiOperation({ summary: 'Resolver credencial activa: nombre, foto y saldo del evento' })
  resolve(@CurrentUser() session: any, @Param('eventId') eventId: string, @Body() dto: ResolveCredentialDto, @Res({ passthrough: true }) response: Response) {
    this.noStore(response);
    return this.wallet.resolveForRecharge(session, idOf(eventId), dto.token);
  }

  @Post('recharges/events/:eventId') @ApiOperation({ summary: 'Recarga atómica con clave idempotente' })
  recharge(@CurrentUser() session: any, @Param('eventId') eventId: string, @Body() dto: RechargeDto, @Res({ passthrough: true }) response: Response) {
    this.noStore(response);
    return this.wallet.recharge(session, idOf(eventId), dto.token, dto.amount, dto.operationKey);
  }

  @Post('recharges/events/:eventId/:transactionId/reverse') @ApiOperation({ summary: 'Revertir recarga propia dentro de 30 segundos' })
  reverse(@CurrentUser() session: any, @Param('eventId') eventId: string, @Param('transactionId') transactionId: string, @Res({ passthrough: true }) response: Response) {
    this.noStore(response);
    return this.wallet.reverse(session, idOf(eventId), idOf(transactionId));
  }

  @Get('management/events/:eventId/wallet/users') @ApiOperation({ summary: 'Buscar usuarios para ajuste administrativo' })
  users(@CurrentUser() session: any, @Param('eventId') eventId: string, @Query('q') query: string) {
    return this.wallet.searchUsers(session, idOf(eventId), query);
  }

  @Get('management/events/:eventId/wallet/users/:userId') @ApiOperation({ summary: 'Ver saldo e historial del usuario en este evento' })
  user(@CurrentUser() session: any, @Param('eventId') eventId: string, @Param('userId') userId: string, @Res({ passthrough: true }) response: Response) {
    this.noStore(response);
    return this.wallet.adminUser(session, idOf(eventId), idOf(userId));
  }

  @Post('management/events/:eventId/wallet/users/:userId/adjust') @ApiOperation({ summary: 'Ajuste con motivo, caso de soporte opcional y auditoría' })
  adjust(@CurrentUser() session: any, @Param('eventId') eventId: string, @Param('userId') userId: string, @Body() dto: AdjustmentDto, @Res({ passthrough: true }) response: Response) {
    this.noStore(response);
    return this.wallet.adjust(session, idOf(eventId), idOf(userId), dto);
  }

  @Post('management/events/:eventId/wallet/expire') @HttpCode(200) @ApiOperation({ summary: 'Procesar ahora el vencimiento de puntos si la fecha ya llegó (idempotente)' })
  expire(@CurrentUser() session: any, @Param('eventId') eventId: string) {
    if (session?.user?.globalRole !== 'ADMIN') throw new ForbiddenException('Solo administración puede procesar vencimientos.');
    return this.expiration.expireDue(idOf(eventId));
  }
}
