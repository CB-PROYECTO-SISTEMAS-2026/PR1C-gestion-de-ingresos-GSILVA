import { BadRequestException, Body, Controller, Delete, Get, Param, Patch, Post, Query, UploadedFile, UseGuards, UseInterceptors } from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { ApiBody, ApiConsumes, ApiCookieAuth, ApiTags } from '@nestjs/swagger';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { CurrentUser } from '../common/current-user.decorator';
import { eventImageOptions, isSupportedImage } from '../storage/file-options';
import { StorageService } from '../storage/storage.service';
import { PrismaService } from '../prisma/prisma.service';
import { BusinessInput, CreateEventDto, EventDayInput, NewBusinessInput, NewOrganizationInput, StaffInput, StaffWindowInput, TicketTypeInput, UpdateEventDayDto, UpdateEventDto } from './event-management.dto';
import { EventManagementService, idOf } from './event-management.service';
import { resolveMapLink } from './map-link';

@ApiTags('Gestión de eventos') @ApiCookieAuth('gi_session') @UseGuards(JwtAuthGuard) @Controller('management')
export class EventManagementController {
  constructor(private readonly events: EventManagementService, private readonly prisma: PrismaService, private readonly storage: StorageService) {}
  @Get('events') list(@CurrentUser() user: any, @Query('status') status?: string, @Query('search') search?: string) { return this.events.list(user, status, search); }
  @Get('catalogs') catalogs(@CurrentUser() user: any) { return this.events.catalogs(user); }
  @Get('events/:eventId/staff-candidates') staffCandidates(@CurrentUser() user: any, @Param('eventId') eventId: string, @Query('q') query?: string, @Query('role') role?: string, @Query('availability') availability?: string) { return this.events.staffCandidates(user, idOf(eventId), query, role, availability); }
  @Get('events/:eventId') detail(@CurrentUser() user: any, @Param('eventId') eventId: string) { return this.events.detail(user, idOf(eventId)); }
  @Post('events') create(@CurrentUser() user: any, @Body() dto: CreateEventDto) { return this.events.create(user, dto); }
  @Patch('events/:eventId') update(@CurrentUser() user: any, @Param('eventId') eventId: string, @Body() dto: UpdateEventDto) { return this.events.update(user, idOf(eventId), dto); }
  @Post('events/:eventId/days') addDay(@CurrentUser() user: any, @Param('eventId') eventId: string, @Body() dto: EventDayInput) { return this.events.addDay(user, idOf(eventId), dto); }
  @Patch('events/:eventId/days/:dayId') updateDay(@CurrentUser() user: any, @Param('eventId') eventId: string, @Param('dayId') dayId: string, @Body() dto: UpdateEventDayDto) { return this.events.updateDay(user, idOf(eventId), idOf(dayId), dto); }
  @Post('events/:eventId/ticket-types') addType(@CurrentUser() user: any, @Param('eventId') eventId: string, @Body() dto: TicketTypeInput) { return this.events.saveType(user, idOf(eventId), dto); }
  @Patch('events/:eventId/ticket-types/:typeId') editType(@CurrentUser() user: any, @Param('eventId') eventId: string, @Param('typeId') typeId: string, @Body() dto: TicketTypeInput) { return this.events.saveType(user, idOf(eventId), dto, idOf(typeId)); }
  @Delete('events/:eventId/ticket-types/:typeId') disableType(@CurrentUser() user: any, @Param('eventId') eventId: string, @Param('typeId') typeId: string) { return this.events.disableType(user, idOf(eventId), idOf(typeId)); }
  @Post('events/:eventId/staff') addStaff(@CurrentUser() user: any, @Param('eventId') eventId: string, @Body() dto: StaffInput) { return this.events.addStaff(user, idOf(eventId), dto); }
  @Patch('events/:eventId/staff/:assignmentId/window') staffWindow(@CurrentUser() user: any, @Param('eventId') eventId: string, @Param('assignmentId') assignmentId: string, @Body() dto: StaffWindowInput) { return this.events.updateStaffWindow(user, idOf(eventId), idOf(assignmentId), dto); }
  @Delete('events/:eventId/staff/:assignmentId') endStaff(@CurrentUser() user: any, @Param('eventId') eventId: string, @Param('assignmentId') assignmentId: string) { return this.events.endStaff(user, idOf(eventId), idOf(assignmentId)); }
  @Get('events/:eventId/businesses') businesses(@CurrentUser() user: any, @Param('eventId') eventId: string) { return this.events.eventBusinesses(user, idOf(eventId)); }
  @Post('events/:eventId/businesses') addBusiness(@CurrentUser() user: any, @Param('eventId') eventId: string, @Body() dto: BusinessInput) { return this.events.addBusiness(user, idOf(eventId), dto); }
  /** Convierte un enlace de Google Maps (incluido maps.app.goo.gl) en coordenadas para el mapa del evento. */
  @Post('maps/resolve') resolveMap(@CurrentUser() user: any, @Body() body: { url?: string }) { this.events.assertAdmin(user); return resolveMapLink(String(body?.url ?? '')); }
  @Post('businesses') createBusiness(@CurrentUser() user: any, @Body() dto: NewBusinessInput) { return this.events.createBusiness(user, dto.name); }
  @Post('organizations') async organization(@CurrentUser() user: any, @Body() dto: NewOrganizationInput) {
    this.events.assertAdmin(user);
    const result = await this.prisma.organizations.create({ data: { name: dto.name.trim(), tax_id: dto.taxId, contact_email: dto.contactEmail, contact_phone: dto.contactPhone } });
    return { id: result.id.toString(), name: result.name };
  }
  @Post('assets') @UseInterceptors(FileInterceptor('file', eventImageOptions)) @ApiConsumes('multipart/form-data')
  @ApiBody({ schema: { type: 'object', properties: { file: { type: 'string', format: 'binary' } } } })
  async asset(@CurrentUser() user: any, @UploadedFile() file?: Express.Multer.File) {
    this.events.assertAdmin(user);
    if (!file || !isSupportedImage(file)) throw new BadRequestException('Selecciona una imagen JPEG, PNG o WEBP válida.');
    const uploaded = await this.storage.uploadEventImage(file);
    try {
      const asset = await this.prisma.media_assets.create({ data: { provider: uploaded.provider, public_id: uploaded.publicId, url: uploaded.secureUrl, mime_type: uploaded.mimeType, size_bytes: BigInt(uploaded.bytes), width: uploaded.width, height: uploaded.height, original_filename: uploaded.originalFilename, resource_type: 'image', uploaded_by: idOf(user.user.id) } });
      return { id: asset.id.toString(), url: asset.url };
    } catch (error) { await this.storage.remove(uploaded.publicId).catch(() => undefined); throw error; }
  }
}
