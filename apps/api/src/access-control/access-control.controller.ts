import { Body, Controller, Param, ParseIntPipe, Post, UseGuards } from '@nestjs/common';
import { ApiCookieAuth, ApiTags } from '@nestjs/swagger';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { CurrentUser } from '../common/current-user.decorator';
import { AccessTransitionDto } from './access-control.dto';
import { AccessControlService } from './access-control.service';

@ApiTags('Entradas y salidas') @ApiCookieAuth('gi_session') @UseGuards(JwtAuthGuard) @Controller('supervisor/access/events/:eventId')
export class AccessControlController {
  constructor(private readonly access: AccessControlService) {}
  @Post('transition') transition(@CurrentUser() session: any, @Param('eventId', ParseIntPipe) eventId: number, @Body() dto: AccessTransitionDto) { return this.access.transition(session, BigInt(eventId), dto.token, dto.action); }
}
