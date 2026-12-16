import { Body, Controller, Get, HttpCode, Param, Post, Query, UseGuards } from '@nestjs/common';
import { ApiCookieAuth, ApiOperation, ApiProperty, ApiPropertyOptional, ApiTags } from '@nestjs/swagger';
import { IsIn, IsOptional, IsString, Matches, MaxLength } from 'class-validator';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { CurrentUser } from '../common/current-user.decorator';
import { idOf } from '../event-management/event-management.service';
import { CashService } from './cash.service';

export class CloseCashDto {
  @ApiProperty({ example: '3490.00' }) @IsString() @Matches(/^\d{1,7}(\.\d{1,2})?$/, { message: 'Monto inválido.' }) declaredAmount: string;
  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(1000) notes?: string;
}
export class CashFloatDto {
  @ApiProperty({ example: '1500.00' }) @IsString() @Matches(/^\d{1,7}(\.\d{1,2})?$/, { message: 'Monto inválido.' }) amount: string;
}
export class ReviewCashDto {
  @ApiProperty({ enum: ['CLOSE', 'OBSERVE'] }) @IsIn(['CLOSE', 'OBSERVE']) decision: 'CLOSE' | 'OBSERVE';
  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(1000) notes?: string;
}

@ApiTags('Cierre de caja') @ApiCookieAuth('gi_session') @UseGuards(JwtAuthGuard) @Controller()
export class CashController {
  constructor(private readonly cash: CashService) {}
  @Get('cash/me/open') @ApiOperation({ summary: 'Cajas abiertas propias en cualquier evento (aviso antes de cerrar sesión)' })
  mineOpen(@CurrentUser() session: any) { return this.cash.openForOperator(session); }
  @Get('cash/events/:eventId/current') @ApiOperation({ summary: 'Caja abierta del operador con efectivo esperado en vivo' })
  current(@CurrentUser() session: any, @Param('eventId') eventId: string) { return this.cash.current(session, idOf(eventId)); }
  @Post('cash/events/:eventId/float') @HttpCode(200) @ApiOperation({ summary: 'Registrar el fondo inicial del turno (abre la caja si hace falta)' })
  float(@CurrentUser() session: any, @Param('eventId') eventId: string, @Body() dto: CashFloatDto) { return this.cash.setFloat(session, idOf(eventId), dto.amount); }
  @Post('cash/events/:eventId/close') @HttpCode(200) @ApiOperation({ summary: 'Declarar el efectivo contado y cerrar el turno' })
  close(@CurrentUser() session: any, @Param('eventId') eventId: string, @Body() dto: CloseCashDto) { return this.cash.close(session, idOf(eventId), dto.declaredAmount, dto.notes); }
  @Get('management/cash-sessions') list(@CurrentUser() session: any, @Query('eventId') eventId?: string, @Query('status') status?: string) { return this.cash.list(session, { eventId: eventId ? idOf(eventId) : undefined, status }); }
  @Post('management/cash-sessions/:id/review') @HttpCode(200) review(@CurrentUser() session: any, @Param('id') id: string, @Body() dto: ReviewCashDto) { return this.cash.review(session, idOf(id), dto.decision, dto.notes); }
}
