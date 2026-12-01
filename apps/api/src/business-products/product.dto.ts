import { IsNumber, IsOptional, IsString, Max, MaxLength, Min, MinLength } from 'class-validator';

export class ProductDto {
  @IsOptional() @IsString() @MinLength(2) @MaxLength(120) name?: string;
  @IsOptional() @IsNumber({ maxDecimalPlaces: 2 }) @Min(0.01) @Max(1000000) basePrice?: number;
  @IsOptional() @IsString() @MaxLength(1000) description?: string | null;
}

export class CreateProductDto {
  @IsString() @MinLength(1) businessId!: string;
  @IsString() @MinLength(2) @MaxLength(120) name!: string;
  @IsNumber({ maxDecimalPlaces: 2 }) @Min(0.01) @Max(1000000) basePrice!: number;
}
