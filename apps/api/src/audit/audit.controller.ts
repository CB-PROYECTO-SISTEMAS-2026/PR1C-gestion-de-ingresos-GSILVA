import { Controller, Get, UseGuards } from '@nestjs/common';
import { ApiCookieAuth, ApiTags } from '@nestjs/swagger';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { Roles } from '../common/roles.decorator';
import { RolesGuard } from '../common/roles.guard';
import { PrismaService } from '../prisma/prisma.service';
import { serialize } from '../common/serialize';

@ApiTags('Auditoría') @ApiCookieAuth('gi_session') @UseGuards(JwtAuthGuard, RolesGuard) @Roles('ADMIN')
@Controller('admin/audit')
export class AuditController {
  constructor(private readonly prisma: PrismaService) {}
  @Get() async list() {
    return serialize(await this.prisma.audit_logs.findMany({
      include: { users: { select: { id: true, first_name: true, last_name: true } }, events: { select: { id: true, name: true } }, event_assignments: { select: { id: true, role: true, scope: true } } },
      orderBy: [{ created_at: 'desc' }, { id: 'desc' }], take: 100,
    }));
  }
}
