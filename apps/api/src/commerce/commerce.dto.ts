import { ApiProperty } from '@nestjs/swagger';
import { ArrayMinSize, IsArray, IsInt, IsString, IsUUID, Matches, Max, Min, ValidateNested } from 'class-validator';
import { Type } from 'class-transformer';

export class CartLineDto {
  @ApiProperty() @IsString() @Matches(/^[1-9]\d*$/) productId: string;
  @ApiProperty({ minimum: 1, maximum: 100 }) @IsInt() @Min(1) @Max(100) quantity: number;
}

export class SaleDto {
  @ApiProperty() @IsString() @Matches(/^[A-Za-z0-9_-]{40,60}$/) token: string;
  @ApiProperty({ type: [CartLineDto] }) @IsArray() @ArrayMinSize(1) @ValidateNested({ each: true }) @Type(() => CartLineDto) lines: CartLineDto[];
  @ApiProperty() @IsUUID('4') operationKey: string;
}

export class RefundDto {
  @ApiProperty() @IsString() @Matches(/^[A-Za-z0-9_-]{40,60}$/) token: string;
  @ApiProperty({ example: '100.00' }) @IsString() @Matches(/^\d{1,5}(\.\d{1,2})?$/) amount: string;
  @ApiProperty() @IsUUID('4') operationKey: string;
}

export class CredentialPreviewDto {
  @ApiProperty() @IsString() @Matches(/^[A-Za-z0-9_-]{40,60}$/) token: string;
}
