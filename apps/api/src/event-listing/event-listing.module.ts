import { Module } from '@nestjs/common';
import { EventListingController } from './event-listing.controller';
import { EventListingService } from './event-listing.service';

@Module({ controllers: [EventListingController], providers: [EventListingService] })
export class EventListingModule {}
