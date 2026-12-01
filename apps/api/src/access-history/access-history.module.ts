import { Module } from '@nestjs/common';
import { AccessHistoryController } from './access-history.controller';
import { AccessHistoryService } from './access-history.service';

@Module({ controllers: [AccessHistoryController], providers: [AccessHistoryService] })
export class AccessHistoryModule {}
