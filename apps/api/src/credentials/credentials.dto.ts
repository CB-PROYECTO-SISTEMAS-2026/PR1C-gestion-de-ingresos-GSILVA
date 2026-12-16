import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsInt, IsOptional, IsString, Max, MaxLength, Min, MinLength } from 'class-validator';

export class BatchDto {
  @ApiProperty({ minimum: 1, maximum: 500 }) @IsInt() @Min(1) @Max(500) requestedQuantity: number;
  @ApiProperty({ minimum: 0, maximum: 500 }) @IsInt() @Min(0) @Max(500) reserveQuantity: number;
  @ApiProperty({ minimum: 20, maximum: 50 }) @IsInt() @Min(20) @Max(50) sizeMm: number;
}

export class AssignCredentialDto {
  @ApiProperty() @IsString() ticketId: string;
  @ApiProperty({ description: 'Token opaco leído del QR físico' }) @IsString() token: string;
  @ApiPropertyOptional() @IsOptional() @IsString() @MinLength(3) @MaxLength(255) reason?: string;
}

export class InvalidateCredentialDto {
  @ApiProperty() @IsString() ticketId: string;
  @ApiProperty() @IsString() @MinLength(3) @MaxLength(255) reason: string;
}
