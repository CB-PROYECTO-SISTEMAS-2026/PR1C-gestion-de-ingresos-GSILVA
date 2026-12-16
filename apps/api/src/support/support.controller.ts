import { Body, Controller, Get, HttpCode, Param, Patch, Post, Query, UseGuards } from '@nestjs/common';
import { ApiCookieAuth, ApiTags } from '@nestjs/swagger';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { CurrentUser } from '../common/current-user.decorator';
import { idOf } from '../event-management/event-management.service';
import { AuthorizePhotoDto, CreateSupportDto, UpdateSupportDto } from './support.dto';
import { SupportService } from './support.service';

@ApiTags('Soporte') @ApiCookieAuth('gi_session') @UseGuards(JwtAuthGuard) @Controller('support')
export class SupportController {
  constructor(private readonly support: SupportService) {}
  @Post() create(@CurrentUser() user: any, @Body() dto: CreateSupportDto) { return this.support.create(user, dto); }
  @Get('mine') mine(@CurrentUser() user: any) { return this.support.mine(user); }
  @Get('my-events') myEvents(@CurrentUser() user: any) { return this.support.myEvents(user); }
  @Get('admin') list(@CurrentUser() user: any, @Query('status') status?: string, @Query('category') category?: string, @Query('eventId') eventId?: string) { return this.support.list(user, status, category, eventId ? idOf(eventId) : undefined); }
  @Get(':id') one(@CurrentUser() user: any, @Param('id') id: string) { return this.support.one(user, idOf(id)); }
  @Patch(':id') update(@CurrentUser() user: any, @Param('id') id: string, @Body() dto: UpdateSupportDto) { return this.support.update(user, idOf(id), dto); }
  @Post(':id/authorize-photo-change') @HttpCode(200) authorizePhoto(@CurrentUser() user: any, @Param('id') id: string, @Body() dto: AuthorizePhotoDto) { return this.support.authorizePhotoChange(user, idOf(id), dto.reason); }
}
