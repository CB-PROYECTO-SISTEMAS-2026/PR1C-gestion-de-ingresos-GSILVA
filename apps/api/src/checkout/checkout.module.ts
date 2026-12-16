import { Module } from '@nestjs/common';
import { CheckoutController } from './checkout.controller';
import { CheckoutService } from './checkout.service';
import { EventManagementModule } from '../event-management/event-management.module';
import { CredentialsModule } from '../credentials/credentials.module';
import { InvitationsModule } from '../invitations/invitations.module';
@Module({ imports: [EventManagementModule, CredentialsModule, InvitationsModule], controllers: [CheckoutController], providers: [CheckoutService] })
export class CheckoutModule {}
