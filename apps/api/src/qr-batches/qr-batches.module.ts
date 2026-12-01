import { Module } from '@nestjs/common';
import { QrBatchesController } from './qr-batches.controller';
import { QrBatchesService } from './qr-batches.service';
@Module({controllers:[QrBatchesController],providers:[QrBatchesService]})
export class QrBatchesModule{}
