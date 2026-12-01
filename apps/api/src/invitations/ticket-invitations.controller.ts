import { Body, Controller, HttpCode, Post, UseGuards } from '@nestjs/common';
import { ApiCookieAuth, ApiTags } from '@nestjs/swagger';
import { IsString, Matches } from 'class-validator';
import { CurrentUser } from '../common/current-user.decorator';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { TicketInvitationsService } from './ticket-invitations.service';

class TicketInvitationTokenDto {
  @IsString() @Matches(/^[a-f0-9]{64}$/i) token!: string;
}

@ApiTags('Invitaciones de entradas')
@Controller('invitations')
export class TicketInvitationsController {
  constructor(private readonly invitations: TicketInvitationsService) {}

  @Post('preview') @HttpCode(200)
  preview(@Body() dto: TicketInvitationTokenDto) { return this.invitations.preview(dto.token); }

  @Post('accept') @HttpCode(200) @UseGuards(JwtAuthGuard) @ApiCookieAuth('gi_session')
  accept(@CurrentUser() session: any, @Body() dto: TicketInvitationTokenDto) { return this.invitations.accept(session.user, dto.token); }
}
