import { Body, Controller, Delete, Get, HttpCode, Param, Post, Query, UseGuards } from '@nestjs/common';
import { ApiCookieAuth, ApiOperation, ApiProperty, ApiPropertyOptional, ApiTags } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import { IsEmail, IsIn, IsNotEmpty, IsOptional, IsString, Matches, MaxLength } from 'class-validator';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { CurrentUser } from '../common/current-user.decorator';
import { idOf } from '../event-management/event-management.service';
import { InvitationsService } from './invitations.service';

export class InvitationTokenDto { @ApiProperty() @IsString() @Matches(/^[a-f0-9]{64}$/i, { message: 'El enlace de invitación no es válido.' }) token: string; }
class PersonDto {
  @ApiProperty() @IsString() @IsNotEmpty({ message: 'El nombre es obligatorio.' }) @MaxLength(100) firstName: string;
  @ApiProperty() @IsString() @IsNotEmpty({ message: 'El apellido es obligatorio.' }) @MaxLength(100) lastName: string;
  @ApiProperty() @IsEmail({}, { message: 'Ingresa un correo válido.' }) @MaxLength(255) email: string;
}
export class StaffInvitationDto extends PersonDto {
  @ApiProperty({ enum: ['RECARGADOR', 'SUPERVISOR_ACCESOS', 'SUPERVISOR_MANILLAS', 'REFUND_OPERATOR', 'BUSINESS_USER'] }) @IsIn(['RECARGADOR', 'SUPERVISOR_ACCESOS', 'SUPERVISOR_MANILLAS', 'REFUND_OPERATOR', 'BUSINESS_USER'], { message: 'Rol de personal inválido.' }) role: string;
  @ApiProperty() @IsString() @Matches(/^\d+$/, { message: 'Elige un evento.' }) eventId: string;
  @ApiPropertyOptional({ description: 'Solo para representantes de negocio' }) @IsOptional() @IsString() @Matches(/^\d+$/) businessId?: string;
}
export class HelperInvitationDto extends PersonDto { @ApiProperty() @IsString() @Matches(/^\d+$/, { message: 'Elige una tienda.' }) storeId: string; }

@ApiTags('Invitaciones') @Controller()
export class InvitationsController {
  constructor(private readonly invitations: InvitationsService) {}

  @Post('invitations/preview') @HttpCode(200) @Throttle({ default: { limit: 20, ttl: 60_000 } }) @ApiOperation({ summary: 'Vista pública del enlace (no consume el token)' })
  preview(@Body() dto: InvitationTokenDto) { return this.invitations.preview(dto.token); }

  @Post('invitations/accept') @HttpCode(200) @UseGuards(JwtAuthGuard) @ApiCookieAuth('gi_session') @Throttle({ default: { limit: 10, ttl: 60_000 } })
  accept(@CurrentUser() session: any, @Body() dto: InvitationTokenDto) { return this.invitations.accept(session, dto.token); }

  @Post('management/staff-invitations') @UseGuards(JwtAuthGuard) @ApiCookieAuth('gi_session')
  inviteStaff(@CurrentUser() session: any, @Body() dto: StaffInvitationDto) { return this.invitations.inviteStaff(session, { firstName: dto.firstName, lastName: dto.lastName, email: dto.email, roleKey: dto.role, eventId: idOf(dto.eventId), businessId: dto.businessId ? idOf(dto.businessId) : undefined }); }

  @Get('management/staff-invitations') @UseGuards(JwtAuthGuard) @ApiCookieAuth('gi_session')
  staff(@CurrentUser() session: any, @Query('eventId') eventId?: string) { return this.invitations.listStaff(session, eventId ? idOf(eventId) : undefined); }

  @Post('business/events/:eventId/businesses/:businessId/helper-invitations') @UseGuards(JwtAuthGuard) @ApiCookieAuth('gi_session')
  inviteHelper(@CurrentUser() session: any, @Param('eventId') eventId: string, @Param('businessId') businessId: string, @Body() dto: HelperInvitationDto) { return this.invitations.inviteHelper(session, idOf(eventId), idOf(businessId), { firstName: dto.firstName, lastName: dto.lastName, email: dto.email, storeId: idOf(dto.storeId) }); }

  @Get('business/events/:eventId/businesses/:businessId/helper-invitations') @UseGuards(JwtAuthGuard) @ApiCookieAuth('gi_session')
  helpers(@CurrentUser() session: any, @Param('eventId') eventId: string, @Param('businessId') businessId: string) { return this.invitations.listHelpers(session, idOf(eventId), idOf(businessId)); }

  @Post('invitations/:id/resend') @HttpCode(200) @UseGuards(JwtAuthGuard) @ApiCookieAuth('gi_session') @Throttle({ default: { limit: 5, ttl: 600_000 } })
  resend(@CurrentUser() session: any, @Param('id') id: string) { return this.invitations.resend(session, idOf(id)); }

  @Delete('invitations/:id') @UseGuards(JwtAuthGuard) @ApiCookieAuth('gi_session')
  revoke(@CurrentUser() session: any, @Param('id') id: string) { return this.invitations.revoke(session, idOf(id)); }
}
