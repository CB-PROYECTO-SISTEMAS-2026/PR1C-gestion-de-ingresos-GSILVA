import { Body, Controller, Get, Param, ParseIntPipe, Patch, UseGuards } from '@nestjs/common';
import { ApiCookieAuth, ApiTags } from '@nestjs/swagger';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { CurrentUser } from '../common/current-user.decorator';
import { AccessModeService } from './access-mode.service';
import { UpdateAccessModeDto } from './access-mode.dto';

@ApiTags('Modalidad de acceso') @ApiCookieAuth('gi_session') @UseGuards(JwtAuthGuard) @Controller('management/access-mode/events')
export class AccessModeController {
  constructor(private readonly accessMode: AccessModeService) {}
  @Get() list(@CurrentUser() session: any) { return this.accessMode.list(session); }
  @Patch(':eventId') update(@CurrentUser() session: any, @Param('eventId', ParseIntPipe) eventId: number, @Body() dto: UpdateAccessModeDto) { return this.accessMode.update(session, BigInt(eventId), dto.accessMode, dto.wristbandCutoffAt); }
}
