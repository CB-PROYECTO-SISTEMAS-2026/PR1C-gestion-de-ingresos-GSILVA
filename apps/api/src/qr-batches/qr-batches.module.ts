import { Module } from '@nestjs/common';
import { QrBatchesController } from './qr-batches.controller';
import { QrBatchesService } from './qr-batches.service';
import { WristbandAssignmentController } from './wristband-assignment.controller';
import { WristbandAssignmentService } from './wristband-assignment.service';
import { VirtualQrController } from './virtual-qr.controller';
import { VirtualQrService } from './virtual-qr.service';
import { EntryScanController } from './entry-scan.controller';
import { EntryScanService } from './entry-scan.service';
@Module({controllers:[QrBatchesController,WristbandAssignmentController,VirtualQrController,EntryScanController],providers:[QrBatchesService,WristbandAssignmentService,VirtualQrService,EntryScanService]})
export class QrBatchesModule{}
