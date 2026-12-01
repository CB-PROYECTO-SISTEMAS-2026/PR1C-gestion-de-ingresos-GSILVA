import { Controller, Get, Param, ParseIntPipe, UseGuards } from '@nestjs/common';
import { ApiCookieAuth, ApiTags } from '@nestjs/swagger';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { CurrentUser } from '../common/current-user.decorator';
import { OrganizerFinancialReportService } from './organizer-financial-report.service';

@ApiTags('Reporte de recargas y ventas') @ApiCookieAuth('gi_session') @UseGuards(JwtAuthGuard)
@Controller('organizer/events/:eventId/recharges-sales')
export class OrganizerFinancialReportController {
  constructor(private readonly reports: OrganizerFinancialReportService) {}
  @Get() report(@CurrentUser() session: any, @Param('eventId', ParseIntPipe) eventId: number) { return this.reports.report(session, BigInt(eventId)); }
}
