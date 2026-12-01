import { Module } from '@nestjs/common';
import { TicketInvitationsController } from './ticket-invitations.controller';
import { TicketInvitationsService } from './ticket-invitations.service';

@Module({ controllers: [TicketInvitationsController], providers: [TicketInvitationsService] })
export class TicketInvitationsModule {}
