import { Global, Module } from '@nestjs/common';
import { CloudinaryStorageService } from './cloudinary-storage.service';
import { StorageService } from './storage.service';

@Global()
@Module({ providers: [{ provide: StorageService, useClass: CloudinaryStorageService }], exports: [StorageService] })
export class StorageModule {}
