import { Module } from '@nestjs/common';
import { QrBatchesController } from './qr-batches.controller';
import { QrBatchesService } from './qr-batches.service';
import { WristbandAssignmentController } from './wristband-assignment.controller';
import { WristbandAssignmentService } from './wristband-assignment.service';
import { VirtualQrController } from './virtual-qr.controller';
import { VirtualQrService } from './virtual-qr.service';
@Module({controllers:[QrBatchesController,WristbandAssignmentController,VirtualQrController],providers:[QrBatchesService,WristbandAssignmentService,VirtualQrService]})
export class QrBatchesModule{}
