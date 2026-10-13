import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module';
import { AdminAssignmentsController } from './admin-assignments.controller';
import { AssignmentsController } from './assignments.controller';
import { AssignmentsService } from './assignments.service';
@Module({imports:[AuthModule],controllers:[AssignmentsController,AdminAssignmentsController],providers:[AssignmentsService]})
export class AssignmentsModule {}
