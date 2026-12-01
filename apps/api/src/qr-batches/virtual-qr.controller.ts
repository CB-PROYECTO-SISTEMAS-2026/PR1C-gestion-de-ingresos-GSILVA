import { Controller, Get, Param, ParseIntPipe, UseGuards } from '@nestjs/common';
import { ApiCookieAuth, ApiTags } from '@nestjs/swagger';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { CurrentUser } from '../common/current-user.decorator';
import { VirtualQrService } from './virtual-qr.service';

@ApiTags('QR virtual') @ApiCookieAuth('gi_session') @UseGuards(JwtAuthGuard) @Controller('tickets/me')
export class VirtualQrController {
  constructor(private readonly virtualQr: VirtualQrService) {}
  @Get(':ticketId/qr') get(@CurrentUser() session: any, @Param('ticketId', ParseIntPipe) ticketId: number) { return this.virtualQr.forTicket(session, BigInt(ticketId)); }
}
