import { Controller, Get, Param, ParseIntPipe, UseGuards } from '@nestjs/common';
import { ApiCookieAuth, ApiTags } from '@nestjs/swagger';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { CurrentUser } from '../common/current-user.decorator';
import { SalesReportService } from './sales-report.service';

@ApiTags('Historial y métricas de ventas') @ApiCookieAuth('gi_session') @UseGuards(JwtAuthGuard)
@Controller('sales/events/:eventId/report')
export class SalesReportController {
  constructor(private readonly reports: SalesReportService) {}
  @Get() report(@CurrentUser() session: any, @Param('eventId', ParseIntPipe) eventId: number) { return this.reports.report(session, BigInt(eventId)); }
}
