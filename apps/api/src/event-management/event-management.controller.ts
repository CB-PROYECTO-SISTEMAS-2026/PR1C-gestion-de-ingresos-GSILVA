import { Body, Controller, Get, Param, ParseIntPipe, Patch, Post, UseGuards } from '@nestjs/common';
import { ApiCookieAuth, ApiTags } from '@nestjs/swagger';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { CurrentUser } from '../common/current-user.decorator';
import { CreateEventDto, UpdateEventDto } from './event-management.dto';
import { EventManagementService } from './event-management.service';

@ApiTags('Gestión de eventos')
@ApiCookieAuth('gi_session')
@UseGuards(JwtAuthGuard)
@Controller('management/events')
export class EventManagementController {
  constructor(private readonly events: EventManagementService) {}

  @Post()
  create(@CurrentUser() session: any, @Body() dto: CreateEventDto) { return this.events.create(session, dto); }

  @Get(':eventId')
  detail(@CurrentUser() session: any, @Param('eventId', ParseIntPipe) eventId: number) {
    return this.events.detail(session, BigInt(eventId));
  }

  @Patch(':eventId')
  update(@CurrentUser() session: any, @Param('eventId', ParseIntPipe) eventId: number, @Body() dto: UpdateEventDto) {
    return this.events.update(session, BigInt(eventId), dto);
  }

  @Get(':eventId/capacity')
  capacity(@CurrentUser() session: any, @Param('eventId', ParseIntPipe) eventId: number) {
    return this.events.capacity(session, BigInt(eventId));
  }
}
