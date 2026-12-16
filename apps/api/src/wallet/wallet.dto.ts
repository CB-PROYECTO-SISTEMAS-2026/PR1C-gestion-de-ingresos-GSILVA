import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsIn, IsOptional, IsString, IsUUID, Matches, MaxLength, MinLength } from 'class-validator';

export class ResolveCredentialDto {
  @ApiProperty() @IsString() @Matches(/^[A-Za-z0-9_-]{40,60}$/, { message: 'El QR no es válido.' }) token: string;
}

export class RechargeDto extends ResolveCredentialDto {
  @ApiProperty({ example: '100.00' }) @IsString() @Matches(/^\d{1,5}(\.\d{1,2})?$/, { message: 'Monto inválido.' }) amount: string;
  @ApiProperty() @IsUUID('4') operationKey: string;
}

export class AdjustmentDto {
  @ApiProperty() @IsString() @Matches(/^\d{1,5}(\.\d{1,2})?$/, { message: 'Monto inválido.' }) amount: string;
  @ApiProperty({ enum: ['ADD', 'SUBTRACT'] }) @IsIn(['ADD', 'SUBTRACT']) direction: 'ADD' | 'SUBTRACT';
  @ApiProperty() @IsString() @MinLength(10, { message: 'Indica un motivo de al menos 10 caracteres.' }) @MaxLength(255) reason: string;
  @ApiPropertyOptional({ example: 'SUP-000012' }) @IsOptional() @IsString() @Matches(/^SUP-\d{1,12}$/i, { message: 'El código de soporte tiene el formato SUP-000123.' }) supportCode?: string;
}
