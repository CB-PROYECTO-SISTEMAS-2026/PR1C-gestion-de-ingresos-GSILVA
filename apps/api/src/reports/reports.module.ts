import { Controller, Get, Param, UseGuards, Module } from '@nestjs/common';
import { ApiCookieAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { CurrentUser } from '../common/current-user.decorator';
import { EventManagementModule } from '../event-management/event-management.module';
import { idOf } from '../event-management/event-management.service';
import { MailService } from '../mail/mail.service';
import { ReportsService } from './reports.service';

@ApiTags('Reportes') @ApiCookieAuth('gi_session') @UseGuards(JwtAuthGuard) @Controller('management')
export class ReportsController {
  constructor(private readonly reports: ReportsService, private readonly mail: MailService) {}
  @Get('overview') @ApiOperation({ summary: 'Panel ejecutivo de administración con cifras reales' })
  overview(@CurrentUser() session: any) { return this.reports.overview(session); }
  @Get('reports/events') @ApiOperation({ summary: 'Resumen comparativo de todos los eventos y alertas de stock' })
  summary(@CurrentUser() session: any) { return this.reports.eventsSummary(session); }
  @Get('businesses') @ApiOperation({ summary: 'Negocios asociados: tiendas, catálogo, eventos, ventas y liquidaciones' })
  businesses(@CurrentUser() session: any) { return this.reports.businessesOverview(session); }
  @Get('staff') @ApiOperation({ summary: 'Personal QPass asignado en todos los eventos' })
  staff(@CurrentUser() session: any) { return this.reports.staffOverview(session); }
  @Get('events/:eventId/report') @ApiOperation({ summary: 'Reporte integral del evento: aforo, accesos, billeteras, ventas, stock, cajas y liquidaciones' })
  event(@CurrentUser() session: any, @Param('eventId') eventId: string) { return this.reports.eventReport(session, idOf(eventId)); }
  @Get('mail-status') @ApiOperation({ summary: 'Proveedor de correo configurado (sin secretos)' })
  mailStatus(@CurrentUser() session: any) { if (session?.user?.globalRole !== 'ADMIN') return { provider: 'oculto' }; return this.mail.status(); }
}

@Module({ imports: [EventManagementModule], controllers: [ReportsController], providers: [ReportsService] })
export class ReportsModule {}
