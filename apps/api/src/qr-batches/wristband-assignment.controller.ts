import { Body, Controller, Get, Param, ParseIntPipe, Post, Query, UseGuards } from '@nestjs/common';
import { ApiCookieAuth, ApiTags } from '@nestjs/swagger';
import { IsNotEmpty, IsString, MaxLength } from 'class-validator';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { CurrentUser } from '../common/current-user.decorator';
import { WristbandAssignmentService } from './wristband-assignment.service';

class AssignWristbandDto {
  @IsString() @IsNotEmpty() @MaxLength(50) publicCode!: string;
}

@ApiTags('Asignación de manillas') @ApiCookieAuth('gi_session') @UseGuards(JwtAuthGuard)
@Controller('supervisor/wristbands/events/:eventId')
export class WristbandAssignmentController {
  constructor(private readonly wristbands: WristbandAssignmentService) {}

  @Get('tickets') search(@CurrentUser() session: any, @Param('eventId', ParseIntPipe) eventId: number, @Query('q') query = '') {
    return this.wristbands.search(session, BigInt(eventId), query);
  }

  @Post('tickets/:ticketId/assign') assign(@CurrentUser() session: any, @Param('eventId', ParseIntPipe) eventId: number, @Param('ticketId', ParseIntPipe) ticketId: number, @Body() dto: AssignWristbandDto) {
    return this.wristbands.assign(session, BigInt(eventId), BigInt(ticketId), dto.publicCode);
  }

  @Post('tickets/:ticketId/replace') replace(@CurrentUser() session: any, @Param('eventId', ParseIntPipe) eventId: number, @Param('ticketId', ParseIntPipe) ticketId: number, @Body() dto: AssignWristbandDto) {
    return this.wristbands.replace(session, BigInt(eventId), BigInt(ticketId), dto.publicCode);
  }
}
