import { Body, Controller, Get, Param, Post, Query, Res, UseGuards } from '@nestjs/common';
import { ApiCookieAuth, ApiTags } from '@nestjs/swagger';
import type { Response } from 'express';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { CurrentUser } from '../common/current-user.decorator';
import { idOf } from '../event-management/event-management.service';
import { AssignCredentialDto, BatchDto, ReplaceCredentialDto } from './credentials.dto';
import { CredentialsService } from './credentials.service';

@ApiTags('Lotes QR físicos')
@ApiCookieAuth('gi_session')
@UseGuards(JwtAuthGuard)
@Controller()
export class CredentialsController {
  constructor(private readonly credentials: CredentialsService) {}

  @Get('tickets/:ticketId/credential')
  virtual(@CurrentUser() session: any, @Param('ticketId') ticketId: string, @Res({ passthrough: true }) response: Response) {
    response.setHeader('Cache-Control', 'no-store');
    return this.credentials.virtualFor(idOf(ticketId), idOf(session.user.id));
  }

  @Post('management/events/:eventId/qr-batches')
  createBatch(@CurrentUser() session: any, @Param('eventId') eventId: string, @Body() dto: BatchDto) {
    return this.credentials.createBatch(session, idOf(eventId), dto.reserveQuantity, dto.sizeMm);
  }

  @Get('management/events/:eventId/qr-batches')
  batches(@CurrentUser() session: any, @Param('eventId') eventId: string) {
    return this.credentials.batches(session, idOf(eventId));
  }

  @Get('management/events/:eventId/qr-batches/:batchId/pdf')
  async pdf(@CurrentUser() session: any, @Param('eventId') eventId: string, @Param('batchId') batchId: string, @Res() response: Response) {
    const pdf = await this.credentials.batchPdf(session, idOf(eventId), idOf(batchId));
    response.setHeader('Content-Type', 'application/pdf');
    response.setHeader('Content-Disposition', `attachment; filename="uma-lote-${batchId}.pdf"`);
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
  replace(@CurrentUser() session: any, @Param('eventId') eventId: string, @Body() dto: ReplaceCredentialDto) {
    return this.credentials.assign(session, idOf(eventId), idOf(dto.ticketId), dto.token.trim(), dto.reason);
  }
}
