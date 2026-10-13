import { Controller, ForbiddenException, Get, Param, UseGuards } from '@nestjs/common';
import { ApiCookieAuth, ApiTags } from '@nestjs/swagger';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { CurrentUser } from '../common/current-user.decorator';
import { Roles } from '../common/roles.decorator';
import { RolesGuard } from '../common/roles.guard';
import { AssignmentsService } from './assignments.service';
@ApiTags('Asignaciones') @ApiCookieAuth('gi_session') @UseGuards(JwtAuthGuard) @Controller('assignments/me')
export class AssignmentsController {
  constructor(private readonly service:AssignmentsService){}
  @Get() mine(@CurrentUser() session:any){return this.service.mine(BigInt(session.user.id));}
  @Get('operator') @UseGuards(RolesGuard) @Roles('SUPERVISOR','RECARGADOR','BUSINESS_USER','HELPER','REFUND_OPERATOR')
  operator(@CurrentUser() session:any){return {currentAssignment:session.currentAssignment};}
  @Get('operator/events/:eventId') @UseGuards(RolesGuard) @Roles('SUPERVISOR','RECARGADOR','BUSINESS_USER','HELPER','REFUND_OPERATOR')
  context(@CurrentUser() session:any,@Param('eventId') eventId:string){if(!/^\d+$/.test(eventId))throw new ForbiddenException('Evento inválido.');return this.service.operatorContext(session,BigInt(eventId));}
}
