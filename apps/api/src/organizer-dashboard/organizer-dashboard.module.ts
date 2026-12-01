import { Module } from '@nestjs/common';
import { PrismaModule } from '../prisma/prisma.module';
import { OrganizerDashboardController } from './organizer-dashboard.controller';
import { OrganizerDashboardService } from './organizer-dashboard.service';

@Module({ imports: [PrismaModule], controllers: [OrganizerDashboardController], providers: [OrganizerDashboardService] })
export class OrganizerDashboardModule {}
