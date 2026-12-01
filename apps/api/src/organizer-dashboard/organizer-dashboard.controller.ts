import { Controller, Get, UseGuards } from '@nestjs/common';
import { ApiCookieAuth, ApiTags } from '@nestjs/swagger';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { CurrentUser } from '../common/current-user.decorator';
import { Roles } from '../common/roles.decorator';
import { RolesGuard } from '../common/roles.guard';
import { OrganizerDashboardService } from './organizer-dashboard.service';

@ApiTags('Dashboard organizador') @ApiCookieAuth('gi_session')
@UseGuards(JwtAuthGuard, RolesGuard) @Roles('ORGANIZER')
@Controller('organizer/dashboard')
export class OrganizerDashboardController {
  constructor(private readonly dashboard: OrganizerDashboardService) {}
  @Get() get(@CurrentUser() session: any) { return this.dashboard.get(session); }
  @Get('tickets-capacity') ticketsCapacity(@CurrentUser() session: any) { return this.dashboard.ticketCapacityReport(session); }
  @Get('refunds-expirations') refundsExpirations(@CurrentUser() session: any) { return this.dashboard.refundExpirationReport(session); }
}
