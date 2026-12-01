import { Module } from '@nestjs/common';
import { AccessModeController } from './access-mode.controller';
import { AccessModeService } from './access-mode.service';
@Module({ controllers: [AccessModeController], providers: [AccessModeService] })
export class AccessModeModule {}
