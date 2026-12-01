import { Module } from '@nestjs/common';
import { OrganizerFinancialReportController } from './organizer-financial-report.controller';
import { OrganizerFinancialReportService } from './organizer-financial-report.service';

@Module({ controllers: [OrganizerFinancialReportController], providers: [OrganizerFinancialReportService] })
export class OrganizerFinancialReportModule {}
