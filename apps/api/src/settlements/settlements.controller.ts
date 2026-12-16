import { Body, Controller, Get, HttpCode, Param, Patch, Post, Query, Res, UseGuards } from '@nestjs/common';
import { ApiCookieAuth, ApiOperation, ApiProperty, ApiPropertyOptional, ApiTags } from '@nestjs/swagger';
import { IsBoolean, IsIn, IsOptional, IsString, Matches, MaxLength } from 'class-validator';
import type { Response } from 'express';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { CurrentUser } from '../common/current-user.decorator';
import { idOf } from '../event-management/event-management.service';
import { SettlementsService } from './settlements.service';

export class RequestSettlementDto { @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(1000) notes?: string; }
export class ReviewSettlementDto {
  @ApiProperty({ enum: ['APPROVE', 'REJECT'] }) @IsIn(['APPROVE', 'REJECT']) decision: 'APPROVE' | 'REJECT';
  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(1000) reason?: string;
}
export class PaySettlementDto {
  @ApiProperty() @IsString() @Matches(/^\d+$/) recipientUserId: string;
  @ApiProperty() @IsBoolean() identityVerified: boolean;
  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(1000) notes?: string;
}
export class PayPermissionDto { @ApiProperty() @IsBoolean() allowed: boolean; }
export class AdjustSettlementDto {
  @ApiProperty({ example: '-25.00', description: 'Monto en Bs; negativo descuenta' }) @IsString() @Matches(/^-?\d{1,7}(\.\d{1,2})?$/, { message: 'Ajuste inválido.' }) amount: string;
  @ApiProperty() @IsString() @MaxLength(500) reason: string;
}

@ApiTags('Liquidaciones de negocios') @ApiCookieAuth('gi_session') @UseGuards(JwtAuthGuard) @Controller()
export class SettlementsController {
  constructor(private readonly settlements: SettlementsService) {}

  @Get('business/events/:eventId/businesses/:businessId/settlements') @ApiOperation({ summary: 'Resumen liquidable, liquidación en curso e historial del negocio' })
  view(@CurrentUser() session: any, @Param('eventId') eventId: string, @Param('businessId') businessId: string) { return this.settlements.businessView(session, idOf(eventId), idOf(businessId)); }

  @Post('business/events/:eventId/businesses/:businessId/settlements') @ApiOperation({ summary: 'Solicitar liquidación de las ventas aún no liquidadas' })
  request(@CurrentUser() session: any, @Param('eventId') eventId: string, @Param('businessId') businessId: string, @Body() dto: RequestSettlementDto) { return this.settlements.request(session, idOf(eventId), idOf(businessId), dto.notes); }

  @Get('management/settlements') list(@CurrentUser() session: any, @Query('eventId') eventId?: string, @Query('status') status?: string) { return this.settlements.adminList(session, { eventId: eventId ? idOf(eventId) : undefined, status }); }

  @Post('management/settlements/:id/review') @HttpCode(200) review(@CurrentUser() session: any, @Param('id') id: string, @Body() dto: ReviewSettlementDto) { return this.settlements.review(session, idOf(id), dto.decision, dto.reason); }

  @Post('management/settlements/:id/adjust') @HttpCode(200) @ApiOperation({ summary: 'Ajuste autorizado con motivo antes de aprobar' })
  adjust(@CurrentUser() session: any, @Param('id') id: string, @Body() dto: AdjustSettlementDto) { return this.settlements.adjust(session, idOf(id), dto.amount, dto.reason); }

  @Patch('management/events/:eventId/staff/:assignmentId/settlement-permission') permission(@CurrentUser() session: any, @Param('eventId') eventId: string, @Param('assignmentId') assignmentId: string, @Body() dto: PayPermissionDto) { return this.settlements.setPayPermission(session, idOf(eventId), idOf(assignmentId), dto.allowed); }

  @Get('settlements/payable') @ApiOperation({ summary: 'Liquidaciones aprobadas que la sesión está autorizada a entregar' })
  payable(@CurrentUser() session: any) { return this.settlements.payable(session); }

  @Post('settlements/:id/pay') @HttpCode(200) @ApiOperation({ summary: 'Registrar entrega de dinero tras verificación manual de identidad' })
  pay(@CurrentUser() session: any, @Param('id') id: string, @Body() dto: PaySettlementDto) { return this.settlements.pay(session, idOf(id), { recipientUserId: idOf(dto.recipientUserId), identityVerified: dto.identityVerified, notes: dto.notes }); }

  @Get('settlements/:id/receipt')
  async receipt(@CurrentUser() session: any, @Param('id') id: string, @Res() response: Response) {
    const { code, pdf } = await this.settlements.receipt(session, idOf(id));
    response.setHeader('Content-Type', 'application/pdf');
    response.setHeader('Content-Disposition', `attachment; filename="${code}.pdf"`);
    response.setHeader('Cache-Control', 'no-store');
    response.send(pdf);
  }
}
