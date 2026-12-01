import { Module } from '@nestjs/common';
import { QrBatchesController } from './qr-batches.controller';
import { QrBatchesService } from './qr-batches.service';
import { WristbandAssignmentController } from './wristband-assignment.controller';
import { WristbandAssignmentService } from './wristband-assignment.service';
@Module({controllers:[QrBatchesController,WristbandAssignmentController],providers:[QrBatchesService,WristbandAssignmentService]})
export class QrBatchesModule{}
