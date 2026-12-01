import { ApiProperty } from '@nestjs/swagger';
import { IsInt, IsString, Max, MaxLength, Min, MinLength } from 'class-validator';

export class BatchDto {
  @ApiProperty({ minimum: 0, maximum: 500 })
  @IsInt() @Min(0) @Max(500)
  reserveQuantity: number;

  @ApiProperty({ minimum: 20, maximum: 50, description: 'Lado del QR en milímetros' })
  @IsInt() @Min(20) @Max(50)
  sizeMm: number;
}

export class AssignCredentialDto {
  @ApiProperty()
  @IsString()
  ticketId: string;

  @ApiProperty({ description: 'Token opaco leído del QR físico' })
  @IsString()
  token: string;
}

export class ReplaceCredentialDto extends AssignCredentialDto {
  @ApiProperty({ minLength: 3, maxLength: 255 })
  @IsString() @MinLength(3) @MaxLength(255)
  reason: string;
}
