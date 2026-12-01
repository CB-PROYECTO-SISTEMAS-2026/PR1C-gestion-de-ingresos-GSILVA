import { Type } from 'class-transformer';
import { ArrayMaxSize, ArrayMinSize, IsArray, IsEmail, IsInt, IsOptional, IsString, Matches, Min, MaxLength, ValidateNested } from 'class-validator';

export class BeneficiaryDto {
  @IsString() @MaxLength(200) name!: string;
  @IsEmail() @MaxLength(255) email!: string;
}

export class OrderLineDto {
  @IsString() @Matches(/^\d+$/) ticketTypeId!: string;
  @Type(() => Number) @IsInt() @Min(1) quantity!: number;
  @IsOptional() @IsArray() @ArrayMinSize(1) @ArrayMaxSize(20) @ValidateNested({ each: true }) @Type(() => BeneficiaryDto)
  beneficiaries?: BeneficiaryDto[];
}

export class CreateOrderDto {
  @IsArray() @ArrayMinSize(1) @ArrayMaxSize(20) @ValidateNested({ each: true }) @Type(() => OrderLineDto)
  lines!: OrderLineDto[];
}
