import { Body, Controller, Param, ParseIntPipe, Post, UseGuards } from '@nestjs/common';
import { ApiCookieAuth, ApiTags } from '@nestjs/swagger';
import { IsNotEmpty, IsString, MaxLength } from 'class-validator';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { CurrentUser } from '../common/current-user.decorator';
import { EntryScanService } from './entry-scan.service';

class ScanEntryDto { @IsString() @IsNotEmpty() @MaxLength(2048) token!: string; }

@ApiTags('Registro de accesos') @ApiCookieAuth('gi_session') @UseGuards(JwtAuthGuard) @Controller('supervisor/access/events/:eventId')
export class EntryScanController {
  constructor(private readonly scans: EntryScanService) {}
  @Post('scans') entry(@CurrentUser() session: any, @Param('eventId', ParseIntPipe) eventId: number, @Body() dto: ScanEntryDto) { return this.scans.entry(session, BigInt(eventId), dto.token); }
}
