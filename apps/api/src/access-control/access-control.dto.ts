import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { IsIn, IsInt, IsOptional, IsString, Matches, Max, MaxLength, Min } from 'class-validator';
import type { AccessAction } from './access-rules';

export class AccessScanDto {
  // El formato del token se evalúa en el servicio para auditar las lecturas inválidas en lugar de cortarlas con un 400.
  @ApiProperty({ description: 'Contenido leído del QR' }) @IsString() @MaxLength(512) token: string;
  @ApiProperty({ enum: ['ENTRY', 'EXIT'] }) @IsIn(['ENTRY', 'EXIT']) action: AccessAction;
  @ApiPropertyOptional({ description: 'Jornada; vacío = la jornada en curso o la próxima' }) @IsOptional() @IsString() @Matches(/^\d+$/) eventDayId?: string;
}

export class AccessActivityQueryDto {
  @ApiPropertyOptional({ minimum: 1, maximum: 100 }) @IsOptional() @Type(() => Number) @IsInt() @Min(1) @Max(100) limit?: number;
  @ApiPropertyOptional() @IsOptional() @IsString() @Matches(/^\d+$/) dayId?: string;
}
