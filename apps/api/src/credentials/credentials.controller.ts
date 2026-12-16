import { BadRequestException, Body, Controller, Get, HttpCode, Param, Post, Query, Res, UseGuards } from '@nestjs/common';
import { ApiCookieAuth, ApiTags } from '@nestjs/swagger';
import type { Response } from 'express';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { CurrentUser } from '../common/current-user.decorator';
import { AttendeeOnly } from '../common/account-capabilities';
import { idOf } from '../event-management/event-management.service';
import { AssignCredentialDto, BatchDto, InvalidateCredentialDto } from './credentials.dto';
import { CredentialsService } from './credentials.service';

@ApiTags('Credenciales de acceso')
@ApiCookieAuth('gi_session')
@UseGuards(JwtAuthGuard)
@Controller()
export class CredentialsController {
  constructor(private readonly credentials: CredentialsService) {}

  @Get('tickets/:ticketId/credential') @AttendeeOnly()
  virtual(@CurrentUser() session: any, @Param('ticketId') ticketId: string, @Res({ passthrough: true }) response: Response) {
    response.setHeader('Cache-Control', 'no-store');
    return this.credentials.virtualFor(idOf(ticketId), idOf(session.user.id));
  }

  @Post('management/events/:eventId/qr-batches')
  createBatch(@CurrentUser() session: any, @Param('eventId') eventId: string, @Body() dto: BatchDto) {
    return this.credentials.createBatch(session, idOf(eventId), dto.requestedQuantity, dto.reserveQuantity, dto.sizeMm);
  }

  @Get('management/events/:eventId/qr-batches')
  batches(@CurrentUser() session: any, @Param('eventId') eventId: string) {
    return this.credentials.batches(session, idOf(eventId));
  }

  @Get('management/events/:eventId/qr-batches/:batchId/pdf')
  async pdf(@CurrentUser() session: any, @Param('eventId') eventId: string, @Param('batchId') batchId: string, @Res() response: Response) {
    const pdf = await this.credentials.batchPdf(session, idOf(eventId), idOf(batchId));
    response.setHeader('Content-Type', 'application/pdf');
    response.setHeader('Content-Disposition', `attachment; filename="qpass-lote-${batchId}.pdf"`);
    response.setHeader('Cache-Control', 'no-store');
    response.send(pdf);
  }

  @Get('management/events/:eventId/wristbands/candidates')
  candidates(@CurrentUser() session: any, @Param('eventId') eventId: string, @Query('q') query: string) {
    return this.credentials.candidates(session, idOf(eventId), query);
  }

  @Post('management/events/:eventId/wristbands/assign')
  assign(@CurrentUser() session: any, @Param('eventId') eventId: string, @Body() dto: AssignCredentialDto) {
    return this.credentials.assign(session, idOf(eventId), idOf(dto.ticketId), dto.token.trim());
  }

  @Post('management/events/:eventId/wristbands/replace')
  replace(@CurrentUser() session: any, @Param('eventId') eventId: string, @Body() dto: AssignCredentialDto) {
    if (!dto.reason?.trim()) throw new BadRequestException('Indica el motivo de reposición.');
    return this.credentials.assign(session, idOf(eventId), idOf(dto.ticketId), dto.token, dto.reason);
  }

  @Post('management/events/:eventId/wristbands/invalidate') @HttpCode(200)
  invalidate(@CurrentUser() session: any, @Param('eventId') eventId: string, @Body() dto: InvalidateCredentialDto) {
    return this.credentials.invalidate(session, idOf(eventId), idOf(dto.ticketId), dto.reason);
  }
}
