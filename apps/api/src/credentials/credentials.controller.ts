import { Body, Controller, Get, Param, Post, UseGuards } from '@nestjs/common';
import { ApiCookieAuth, ApiTags } from '@nestjs/swagger';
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
    return this.credentials.createBatch(session, idOf(eventId), dto.reserveQuantity);
  }

  @Get()
  batches(@CurrentUser() session: any, @Param('eventId') eventId: string) {
    return this.credentials.batches(session, idOf(eventId));
  }
}
