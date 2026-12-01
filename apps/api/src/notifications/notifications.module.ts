import { Module } from '@nestjs/common';
import { PrismaModule } from '../prisma/prisma.module';
import { MailModule } from '../mail/mail.module';
import { NotificationsController } from './notifications.controller';
import { ExpirationNotificationsService } from './expiration-notifications.service';

@Module({ imports: [PrismaModule, MailModule], controllers: [NotificationsController], providers: [ExpirationNotificationsService] })
export class NotificationsModule {}
