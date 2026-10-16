import { IsOptional, IsString, Matches, MaxLength, MinLength } from 'class-validator';
import { ApiPropertyOptional } from '@nestjs/swagger';
export class UpdateProfileDto {
  @ApiPropertyOptional() @IsOptional() @IsString() @MinLength(2) @MaxLength(100) firstName?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() @MinLength(2) @MaxLength(100) lastName?: string;
  @ApiPropertyOptional() @IsOptional() @Matches(/^\+?[0-9\s-]{7,20}$/, { message: 'Ingresa un teléfono válido.' }) phone?: string;
}
