import { Type } from 'class-transformer';
import { ArrayMinSize, IsArray, IsInt, IsString, IsUUID, Matches, Max, MaxLength, Min, MinLength, ValidateNested } from 'class-validator';

export class SaleItemDto {
  @IsString() @Matches(/^\d+$/) productId!: string;
  @Type(() => Number) @IsInt() @Min(1) @Max(1000) quantity!: number;
}

export class SalePreviewDto {
  @IsString() @MinLength(1) @MaxLength(2048) token!: string;
  @IsString() @Matches(/^\d+$/) storeId!: string;
  @IsArray() @ArrayMinSize(1) @ValidateNested({ each: true }) @Type(() => SaleItemDto) items!: SaleItemDto[];
}

export class ConfirmSaleDto extends SalePreviewDto {
  @IsUUID() requestId!: string;
}
