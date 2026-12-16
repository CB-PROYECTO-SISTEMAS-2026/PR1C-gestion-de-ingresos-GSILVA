import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { ArrayMaxSize, ArrayMinSize, IsArray, IsEmail, IsNotEmpty, IsString, MaxLength, ValidateNested } from 'class-validator';

export class BeneficiaryInput {
  @ApiProperty() @IsString() @IsNotEmpty() @MaxLength(200) name: string;
  @ApiProperty() @IsEmail({}, { message: 'Ingresa un correo válido para cada beneficiario.' }) email: string;
}
export class OrderLineInput {
  @ApiProperty() @IsString() ticketTypeId: string;
  @ApiProperty({ type: [BeneficiaryInput] }) @IsArray() @ArrayMinSize(1) @ArrayMaxSize(20) @ValidateNested({ each: true }) @Type(() => BeneficiaryInput) beneficiaries: BeneficiaryInput[];
}
export class CreateOrderDto {
  @ApiProperty({ type: [OrderLineInput] }) @IsArray() @ArrayMinSize(1) @ArrayMaxSize(10) @ValidateNested({ each: true }) @Type(() => OrderLineInput) lines: OrderLineInput[];
}
export class RejectOrderDto {
  @ApiPropertyOptional() @IsString() @IsNotEmpty() @MaxLength(1000) reason: string;
}
