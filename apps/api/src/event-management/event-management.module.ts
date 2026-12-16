import { Module } from '@nestjs/common';
import { EventManagementController } from './event-management.controller';
import { EventManagementService } from './event-management.service';
import { EventLifecycleService } from './event-lifecycle.service';
@Module({ controllers: [EventManagementController], providers: [EventManagementService, EventLifecycleService], exports: [EventManagementService, EventLifecycleService] })
export class EventManagementModule {}
