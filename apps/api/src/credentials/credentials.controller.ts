import { Body, Controller, Get, Param, Post, Res, UseGuards } from '@nestjs/common';
import { ApiCookieAuth, ApiTags } from '@nestjs/swagger';
import type { Response } from 'express';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { CurrentUser } from '../common/current-user.decorator';
import { idOf } from '../event-management/event-management.service';
import { BatchDto } from './credentials.dto';
import { CredentialsService } from './credentials.service';

@ApiTags('Lotes QR físicos')
@ApiCookieAuth('gi_session')
@UseGuards(JwtAuthGuard)
@Controller('management/events/:eventId/qr-batches')
export class CredentialsController {
  constructor(private readonly credentials: CredentialsService) {}

  @Post()
  createBatch(@CurrentUser() session: any, @Param('eventId') eventId: string, @Body() dto: BatchDto) {
    return this.credentials.createBatch(session, idOf(eventId), dto.reserveQuantity, dto.sizeMm);
  }

  @Get()
  batches(@CurrentUser() session: any, @Param('eventId') eventId: string) {
    return this.credentials.batches(session, idOf(eventId));
  }

  @Get(':batchId/pdf')
  async pdf(@CurrentUser() session: any, @Param('eventId') eventId: string, @Param('batchId') batchId: string, @Res() response: Response) {
    const pdf = await this.credentials.batchPdf(session, idOf(eventId), idOf(batchId));
    response.setHeader('Content-Type', 'application/pdf');
    response.setHeader('Content-Disposition', `attachment; filename="uma-lote-${batchId}.pdf"`);
    response.setHeader('Cache-Control', 'no-store');
    response.send(pdf);
  }
}
