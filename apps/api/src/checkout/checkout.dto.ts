import { ApiProperty } from '@nestjs/swagger';
import { IsInt, IsString, Min, Max } from 'class-validator';

export class CreateOrderDto {
  @ApiProperty() @IsString() ticketTypeId: string;
  @ApiProperty() @IsInt() @Min(1) @Max(20) quantity: number;
}
