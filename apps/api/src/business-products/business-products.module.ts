import { Module } from '@nestjs/common';
import { PrismaModule } from '../prisma/prisma.module';
import { BusinessProductsController } from './business-products.controller';
import { BusinessProductsService } from './business-products.service';

@Module({ imports: [PrismaModule], controllers: [BusinessProductsController], providers: [BusinessProductsService] })
export class BusinessProductsModule {}
