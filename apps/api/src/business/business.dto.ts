import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsBoolean, IsIn, IsInt, IsOptional, IsString, Matches, Max, MaxLength, Min, MinLength } from 'class-validator';

export class ProductDto {
  @ApiProperty() @IsString() @MinLength(2) @MaxLength(255) name: string;
  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(2000) description?: string;
  @ApiProperty({ example: '35.00' }) @IsString() @Matches(/^\d{1,5}(\.\d{1,2})?$/, { message: 'Precio inválido.' }) pricePoints: string;
  @ApiPropertyOptional() @IsOptional() @IsBoolean() isActive?: boolean;
  @ApiPropertyOptional({ description: 'Stock inicial en cada tienda del evento' }) @IsOptional() @IsInt() @Min(0) @Max(100000) initialStock?: number;
  @ApiPropertyOptional() @IsOptional() @IsInt() @Min(0) @Max(100000) lowStockThreshold?: number;
}

export class StockMovementDto {
  @ApiProperty({ enum: ['RESTOCK', 'ADJUSTMENT', 'CORRECTION'] }) @IsIn(['RESTOCK', 'ADJUSTMENT', 'CORRECTION']) type: 'RESTOCK' | 'ADJUSTMENT' | 'CORRECTION';
  @ApiProperty({ description: 'RESTOCK: unidades a sumar · ADJUSTMENT: delta con signo · CORRECTION: conteo físico' }) @IsInt() @Min(-100000) @Max(100000) quantity: number;
  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(255) reason?: string;
  @ApiPropertyOptional() @IsOptional() @IsInt() @Min(0) @Max(100000) lowStockThreshold?: number;
}

export class InventorySettingsDto {
  @ApiPropertyOptional() @IsOptional() @IsInt() @Min(0) @Max(100000) lowStockThreshold?: number;
  @ApiPropertyOptional({ description: 'false = deja de controlar stock en esta tienda' }) @IsOptional() @IsBoolean() isActive?: boolean;
}

export class ProductUpdateDto {
  @ApiPropertyOptional() @IsOptional() @IsString() @MinLength(2) @MaxLength(255) name?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(2000) description?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() @Matches(/^\d{1,5}(\.\d{1,2})?$/) pricePoints?: string;
  @ApiPropertyOptional() @IsOptional() @IsBoolean() isActive?: boolean;
}

export class HelperDto {
  @ApiProperty() @IsString() userId: string;
  @ApiProperty() @IsString() storeId: string;
}

export class MoveHelperDto {
  @ApiProperty() @IsString() storeId: string;
}

export class StoreDto {
  @ApiProperty() @IsString() @MinLength(2) @MaxLength(255) name: string;
}

export class UpdateStoreDto {
  @ApiPropertyOptional() @IsOptional() @IsString() @MinLength(2) @MaxLength(255) name?: string;
  @ApiPropertyOptional() @IsOptional() @IsBoolean() isActive?: boolean;
}

export class StoreProductDto {
  @ApiProperty() @IsBoolean() isAvailable: boolean;
  @ApiPropertyOptional() @IsOptional() @IsString() @Matches(/^\d{1,5}(\.\d{1,2})?$/) priceOverride?: string;
}
