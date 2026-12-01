import { ApiProperty } from '@nestjs/swagger';
import { IsInt, Max, Min } from 'class-validator';

export class BatchDto {
  @ApiProperty({ minimum: 0, maximum: 500 })
  @IsInt() @Min(0) @Max(500)
  reserveQuantity: number;
}
