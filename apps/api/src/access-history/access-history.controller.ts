import { Controller, Get, Param, ParseIntPipe, UseGuards } from '@nestjs/common';
import { ApiCookieAuth, ApiTags } from '@nestjs/swagger';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { CurrentUser } from '../common/current-user.decorator';
import { AccessHistoryService } from './access-history.service';

@ApiTags('Historial de accesos') @ApiCookieAuth('gi_session') @UseGuards(JwtAuthGuard) @Controller('management/events/:eventId/access-logs')
export class AccessHistoryController {
  constructor(private readonly history: AccessHistoryService) {}
  @Get() list(@CurrentUser() session: any, @Param('eventId', ParseIntPipe) eventId: number) { return this.history.list(session, BigInt(eventId)); }
}
