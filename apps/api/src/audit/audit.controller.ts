import { Controller, ForbiddenException, Get, NotFoundException, Param, Query, UseGuards } from '@nestjs/common';
import { ApiCookieAuth, ApiTags } from '@nestjs/swagger';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { CurrentUser } from '../common/current-user.decorator';
import { isAdmin, type SessionUser } from '../common/event-staff';
import { idOf } from '../event-management/event-management.service';
import { PrismaService } from '../prisma/prisma.service';
import { AuditQueryDto } from './audit.dto';
import { AuditService } from './audit.service';

@ApiTags('Auditoría') @ApiCookieAuth('gi_session') @UseGuards(JwtAuthGuard) @Controller('management')
export class AuditController {
  constructor(private readonly audit: AuditService, private readonly prisma: PrismaService) {}

  /** Auditoría transversal: todas las operaciones críticas de todos los eventos. */
  @Get('audit')
  global(@CurrentUser() session: SessionUser, @Query() query: AuditQueryDto) {
    if (!isAdmin(session)) throw new ForbiddenException('Solo administración puede consultar la auditoría.');
    return this.audit.listForEvent(undefined, { action: query.action, result: query.result, before: query.before ? idOf(query.before) : undefined, limit: query.limit ?? 50 });
  }

  @Get('events/:eventId/audit')
  async list(@CurrentUser() session: SessionUser, @Param('eventId') eventId: string, @Query() query: AuditQueryDto) {
    if (!isAdmin(session)) throw new ForbiddenException('Solo administración puede consultar la auditoría.');
    const id = idOf(eventId);
    if (!await this.prisma.events.findUnique({ where: { id }, select: { id: true } })) throw new NotFoundException('Evento no encontrado.');
    return this.audit.listForEvent(id, { action: query.action, result: query.result, before: query.before ? idOf(query.before) : undefined, limit: query.limit ?? 50 });
  }
}
