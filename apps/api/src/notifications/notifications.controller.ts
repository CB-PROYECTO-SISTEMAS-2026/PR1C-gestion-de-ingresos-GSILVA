import { Controller, Get, UseGuards } from '@nestjs/common';
import { ApiCookieAuth, ApiTags } from '@nestjs/swagger';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { CurrentUser } from '../common/current-user.decorator';
import { PrismaService } from '../prisma/prisma.service';
import { serialize } from '../common/serialize';

@ApiTags('Notificaciones') @ApiCookieAuth('gi_session') @UseGuards(JwtAuthGuard)
@Controller('notifications/me')
export class NotificationsController {
  constructor(private readonly prisma: PrismaService) {}
  @Get() async mine(@CurrentUser() session: any) { return serialize(await this.prisma.notifications.findMany({ where: { user_id: BigInt(session.user.id) }, orderBy: [{ created_at: 'desc' }, { id: 'desc' }], take: 50 })); }
}
