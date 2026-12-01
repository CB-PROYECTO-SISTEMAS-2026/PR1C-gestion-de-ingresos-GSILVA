import { BadRequestException, Body, Controller, Delete, Get, Param, Patch, Post, Query, UseGuards } from '@nestjs/common';
import { ApiCookieAuth, ApiTags } from '@nestjs/swagger';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { Roles } from '../common/roles.decorator';
import { RolesGuard } from '../common/roles.guard';
import { CreateAssignmentDto, UpdateAssignmentDto } from './assignment.dto';
import { AssignmentsService } from './assignments.service';

@ApiTags('Administración de asignaciones')
@ApiCookieAuth('gi_session')
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles('ADMIN')
@Controller('admin/assignments')
export class AdminAssignmentsController {
  constructor(private readonly service: AssignmentsService) {}

  @Get()
  list() { return this.service.listForAdministration(); }

  @Get('candidates')
  candidates(@Query('search') search?: string) { return this.service.userCandidates(search); }

  @Get('event/:eventId')
  eventAssignments(@Param('eventId') eventId: string) { return this.service.listForEvent(this.parseId(eventId)); }

  @Post()
  create(@Body() dto: CreateAssignmentDto) { return this.service.createForEvent(dto); }

  @Patch(':id')
  update(@Param('id') id: string, @Body() dto: UpdateAssignmentDto) {
    return this.service.updateForEvent(this.parseId(id), dto);
  }

  @Delete(':id')
  finish(@Param('id') id: string) { return this.service.finishForEvent(this.parseId(id)); }

  private parseId(value: string) {
    if (!/^\d+$/.test(value)) throw new BadRequestException('El identificador de asignación no es válido.');
    return BigInt(value);
  }
}
