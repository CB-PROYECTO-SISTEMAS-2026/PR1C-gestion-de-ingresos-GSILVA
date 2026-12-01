import { Module } from '@nestjs/common';
import { PrismaModule } from '../prisma/prisma.module';
import { HelperProductsController } from './helper-products.controller';
import { HelperProductsService } from './helper-products.service';

@Module({ imports: [PrismaModule], controllers: [HelperProductsController], providers: [HelperProductsService] })
export class HelperProductsModule {}
