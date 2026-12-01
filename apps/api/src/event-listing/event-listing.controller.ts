import { Controller, Get, Param, ParseIntPipe, Query, UseGuards } from '@nestjs/common';
import { ApiCookieAuth, ApiTags } from '@nestjs/swagger';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { CurrentUser } from '../common/current-user.decorator';
import { EventListingService } from './event-listing.service';

@ApiTags('Listado administrativo de eventos')
@ApiCookieAuth('gi_session')
@UseGuards(JwtAuthGuard)
@Controller('management/events')
export class EventListingController {
  constructor(private readonly events: EventListingService) {}

  @Get()
  list(@CurrentUser() session: any, @Query('search') search?: string, @Query('status') status?: string) {
    return this.events.list(session, search, status);
  }

  @Get(':eventId')
  detail(@CurrentUser() session: any, @Param('eventId', ParseIntPipe) eventId: number) {
    return this.events.detail(session, BigInt(eventId));
  }
}
