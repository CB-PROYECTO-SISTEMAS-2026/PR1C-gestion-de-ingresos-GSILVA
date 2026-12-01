import { Body, Controller, Get, Param, ParseIntPipe, Patch, Post, UseGuards } from '@nestjs/common';
import { ApiCookieAuth, ApiTags } from '@nestjs/swagger';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { CurrentUser } from '../common/current-user.decorator';
import { AssignBusinessDto, AssignHelperDto, AssignOrganizerDto, CreateEventDto, TicketTypeDto, UpdateEventDto, UpdateTicketTypeDto } from './event-management.dto';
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

  @Get(':eventId/ticket-types')
  ticketTypes(@CurrentUser() session: any, @Param('eventId', ParseIntPipe) eventId: number) {
    return this.events.ticketTypes(session, BigInt(eventId));
  }

  @Post(':eventId/ticket-types')
  createTicketType(@CurrentUser() session: any, @Param('eventId', ParseIntPipe) eventId: number, @Body() dto: TicketTypeDto) {
    return this.events.createTicketType(session, BigInt(eventId), dto);
  }

  @Patch(':eventId/ticket-types/:typeId')
  updateTicketType(@CurrentUser() session: any, @Param('eventId', ParseIntPipe) eventId: number, @Param('typeId', ParseIntPipe) typeId: number, @Body() dto: UpdateTicketTypeDto) {
    return this.events.updateTicketType(session, BigInt(eventId), BigInt(typeId), dto);
  }

  @Get(':eventId/organizers')
  organizers(@CurrentUser() session: any, @Param('eventId', ParseIntPipe) eventId: number) {
    return this.events.organizers(session, BigInt(eventId));
  }

  @Post(':eventId/organizers')
  assignOrganizer(@CurrentUser() session: any, @Param('eventId', ParseIntPipe) eventId: number, @Body() dto: AssignOrganizerDto) {
    return this.events.assignOrganizer(session, BigInt(eventId), dto);
  }

  @Get(':eventId/businesses')
  eventBusinesses(@CurrentUser() session: any, @Param('eventId', ParseIntPipe) eventId: number) {
    return this.events.eventBusinesses(session, BigInt(eventId));
  }

  @Post(':eventId/businesses')
  assignBusiness(@CurrentUser() session: any, @Param('eventId', ParseIntPipe) eventId: number, @Body() dto: AssignBusinessDto) {
    return this.events.assignBusiness(session, BigInt(eventId), dto);
  }

  @Get(':eventId/helpers') helpers(@CurrentUser() session: any, @Param('eventId', ParseIntPipe) eventId: number) { return this.events.helpers(session, BigInt(eventId)); }
  @Post(':eventId/helpers') assignHelper(@CurrentUser() session: any, @Param('eventId', ParseIntPipe) eventId: number, @Body() dto: AssignHelperDto) { return this.events.assignHelper(session, BigInt(eventId), dto); }
}
