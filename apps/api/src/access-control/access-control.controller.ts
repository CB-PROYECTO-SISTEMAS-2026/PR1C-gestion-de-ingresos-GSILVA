import { Body, Controller, Get, HttpCode, Param, Post, Query, UseGuards } from '@nestjs/common';
import { ApiCookieAuth, ApiTags } from '@nestjs/swagger';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { CurrentUser } from '../common/current-user.decorator';
import type { SessionUser } from '../common/event-staff';
import { idOf } from '../event-management/event-management.service';
import { AccessActivityQueryDto, AccessScanDto } from './access-control.dto';
import { AccessControlService } from './access-control.service';

@ApiTags('Control de acceso') @ApiCookieAuth('gi_session') @UseGuards(JwtAuthGuard) @Controller('access/events')
export class AccessControlController {
  constructor(private readonly access: AccessControlService) {}

  @Get()
  events(@CurrentUser() session: SessionUser) { return this.access.operableEvents(session); }

  @Post(':eventId/verify') @HttpCode(200)
  verify(@CurrentUser() session: SessionUser, @Param('eventId') eventId: string, @Body() dto: AccessScanDto) {
    return this.access.verify(session, idOf(eventId), dto.token.trim(), dto.action, dto.eventDayId ? idOf(dto.eventDayId) : undefined);
  }

  @Post(':eventId/movements')
  confirm(@CurrentUser() session: SessionUser, @Param('eventId') eventId: string, @Body() dto: AccessScanDto) {
    return this.access.confirm(session, idOf(eventId), dto.token.trim(), dto.action, dto.eventDayId ? idOf(dto.eventDayId) : undefined);
  }

  @Get(':eventId/activity')
  activity(@CurrentUser() session: SessionUser, @Param('eventId') eventId: string, @Query() query: AccessActivityQueryDto) {
    return this.access.activity(session, idOf(eventId), query.limit ?? 30, query.dayId ? idOf(query.dayId) : undefined);
  }
}
