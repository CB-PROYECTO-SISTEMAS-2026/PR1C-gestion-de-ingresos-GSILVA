import { ApiProperty } from '@nestjs/swagger';
import { ArrayMaxSize, ArrayMinSize, IsArray, IsEmail, IsNotEmpty, IsString, MaxLength, ValidateNested } from 'class-validator';
import { Type } from 'class-transformer';

export class BeneficiaryInput {
  @ApiProperty() @IsString() @IsNotEmpty() @MaxLength(200) name: string;
  @ApiProperty() @IsEmail() email: string;
}
export class CreateOrderDto {
  @ApiProperty() @IsString() ticketTypeId: string;
  @ApiProperty({ type: [BeneficiaryInput] }) @IsArray() @ArrayMinSize(1) @ArrayMaxSize(20) @ValidateNested({ each: true }) @Type(() => BeneficiaryInput) beneficiaries: BeneficiaryInput[];
}
