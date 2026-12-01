import { Type } from 'class-transformer';
import { IsInt, IsOptional, Max, Min } from 'class-validator';
export class CreateQrBatchDto {
  @Type(() => Number) @IsInt() @Min(1) @Max(500) quantity!: number;
  @IsOptional() @Type(() => Number) @IsInt() @Min(0) @Max(500) reserveQuantity?: number;
}
