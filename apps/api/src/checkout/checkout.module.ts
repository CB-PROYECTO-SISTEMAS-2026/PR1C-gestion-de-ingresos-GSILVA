import { Module } from '@nestjs/common';
import { EventManagementModule } from '../event-management/event-management.module';
import { MailModule } from '../mail/mail.module';
import { CheckoutController } from './checkout.controller';
import { CheckoutService } from './checkout.service';

@Module({ imports: [EventManagementModule, MailModule], controllers: [CheckoutController], providers: [CheckoutService] })
export class CheckoutModule {}
