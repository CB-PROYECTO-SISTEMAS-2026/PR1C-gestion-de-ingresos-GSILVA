import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { ArrayMaxSize, IsArray, IsBoolean, IsDateString, IsEmail, IsHexColor, IsIn, IsInt, IsNotEmpty, IsNumber, IsOptional, IsString, Matches, MaxLength, Min, ValidateNested } from 'class-validator';

/** Jornada de un evento multidía. `date` es el día calendario en Bolivia (AAAA-MM-DD). */
export class EventDayInput {
  @ApiProperty({ example: '2026-11-12' }) @Matches(/^\d{4}-\d{2}-\d{2}$/, { message: 'Fecha de jornada inválida.' }) date: string;
  @ApiPropertyOptional({ example: 'Día 1 — Apertura' }) @IsOptional() @IsString() @MaxLength(120) name?: string;
  @ApiProperty() @IsDateString() startAt: string;
  @ApiProperty() @IsDateString() endAt: string;
  @ApiPropertyOptional({ description: 'Aforo del día; vacío usa el aforo general' }) @IsOptional() @IsInt() @Min(1) capacity?: number;
}

export class TicketTypeInput {
  @ApiProperty() @IsString() @IsNotEmpty() @MaxLength(100) name: string;
  @ApiPropertyOptional() @IsOptional() @IsString() description?: string;
  @ApiProperty() @IsNumber({ maxDecimalPlaces: 2 }) @Min(0) price: number;
  @ApiPropertyOptional() @IsOptional() @IsInt() @Min(1) quota?: number;
  @ApiPropertyOptional() @IsOptional() @IsDateString() saleStartAt?: string;
  @ApiPropertyOptional() @IsOptional() @IsDateString() saleEndAt?: string;
  @ApiPropertyOptional() @IsOptional() @IsBoolean() isActive?: boolean;
  /** Al crear un evento: posiciones (0..n) dentro de `days`. Vacío = pase completo (todas las jornadas). */
  @ApiPropertyOptional({ type: [Number] }) @IsOptional() @IsArray() @ArrayMaxSize(60) @IsInt({ each: true }) @Min(0, { each: true }) dayIndexes?: number[];
  /** En un evento existente: ids de `event_days`. Vacío = pase completo. */
  @ApiPropertyOptional({ type: [String] }) @IsOptional() @IsArray() @ArrayMaxSize(60) @IsString({ each: true }) dayIds?: string[];
}

export class NewOrganizationInput {
  @ApiProperty() @IsString() @IsNotEmpty() @MaxLength(255) name: string;
  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(50) taxId?: string;
  @ApiPropertyOptional() @IsOptional() @IsEmail() contactEmail?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(30) contactPhone?: string;
}

export class CreateEventDto {
  @ApiProperty() @IsString() @IsNotEmpty() @MaxLength(255) name: string;
  @ApiPropertyOptional() @IsOptional() @IsString() description?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() organizationId?: string;
  @ApiPropertyOptional({ type: NewOrganizationInput }) @IsOptional() @ValidateNested() @Type(() => NewOrganizationInput) newOrganization?: NewOrganizationInput;
  @ApiProperty() @IsDateString() startAt: string;
  @ApiProperty() @IsDateString() endAt: string;
  @ApiProperty() @IsString() @IsNotEmpty() @MaxLength(255) location: string;
  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(255) venueName?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(500) address?: string;
  @ApiPropertyOptional() @IsOptional() @IsNumber() latitude?: number;
  @ApiPropertyOptional() @IsOptional() @IsNumber() longitude?: number;
  @ApiProperty() @IsInt() @Min(1) maxCapacity: number;
  @ApiProperty() @IsIn(['PHYSICAL_WRISTBAND','VIRTUAL_QR']) accessMode: string;
  @ApiPropertyOptional() @IsOptional() @IsDateString() wristbandCutoffAt?: string;
  @ApiPropertyOptional() @IsOptional() @IsHexColor() primaryColor?: string;
  @ApiPropertyOptional() @IsOptional() @IsHexColor() accentColor?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() logoAssetId?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() bannerAssetId?: string;
  @ApiPropertyOptional({ description: 'Vencimiento de puntos; por defecto, fin del evento + 30 días' }) @IsOptional() @IsDateString() pointsExpireAt?: string;
  @ApiPropertyOptional({ type: [EventDayInput] }) @IsOptional() @IsArray() @ArrayMaxSize(60) @ValidateNested({ each: true }) @Type(() => EventDayInput) days?: EventDayInput[];
  @ApiProperty({ type: [TicketTypeInput] }) @IsArray() @ValidateNested({ each: true }) @Type(() => TicketTypeInput) ticketTypes: TicketTypeInput[];
  @ApiPropertyOptional({ type: [String] }) @IsOptional() @IsArray() @IsString({ each: true }) businessIds?: string[];
  @ApiPropertyOptional({ type: [String] }) @IsOptional() @IsArray() @IsString({ each: true }) organizerUserIds?: string[];
  @ApiPropertyOptional({ type: () => StaffInput, isArray: true }) @IsOptional() @IsArray() @ValidateNested({ each: true }) @Type(() => StaffInput) staff?: StaffInput[];
}

export class UpdateEventDto {
  @ApiPropertyOptional() @IsOptional() @IsString() @IsNotEmpty() @MaxLength(255) name?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() description?: string;
  @ApiPropertyOptional() @IsOptional() @IsDateString() startAt?: string;
  @ApiPropertyOptional() @IsOptional() @IsDateString() endAt?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() location?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(255) venueName?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(500) address?: string;
  @ApiPropertyOptional() @IsOptional() @IsNumber() latitude?: number;
  @ApiPropertyOptional() @IsOptional() @IsNumber() longitude?: number;
  @ApiPropertyOptional() @IsOptional() @IsInt() @Min(1) maxCapacity?: number;
  @ApiPropertyOptional() @IsOptional() @IsIn(['PHYSICAL_WRISTBAND','VIRTUAL_QR']) accessMode?: string;
  @ApiPropertyOptional() @IsOptional() @IsDateString() wristbandCutoffAt?: string;
  @ApiPropertyOptional() @IsOptional() @IsHexColor() primaryColor?: string;
  @ApiPropertyOptional() @IsOptional() @IsHexColor() accentColor?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() organizationId?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() logoAssetId?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() bannerAssetId?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() bankQrAssetId?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() bankInstructions?: string;
  @ApiPropertyOptional() @IsOptional() @IsDateString() pointsExpireAt?: string;
  @ApiPropertyOptional() @IsOptional() @IsIn(['PROGRAMADO','ACTIVO','FINALIZADO','CANCELADO']) status?: string;
}

export class UpdateEventDayDto {
  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(120) name?: string;
  @ApiPropertyOptional() @IsOptional() @IsDateString() startAt?: string;
  @ApiPropertyOptional() @IsOptional() @IsDateString() endAt?: string;
  /** `null` vuelve al aforo general. */
  @ApiPropertyOptional() @IsOptional() @IsInt() @Min(1) capacity?: number | null;
  @ApiPropertyOptional() @IsOptional() @IsIn(['ACTIVO', 'CANCELADO']) status?: string;
}

/** Horario operativo de una asignación. Sin fechas = automático según el rol; sin días = todo el evento. */
export class StaffWindowInput {
  @ApiPropertyOptional({ description: 'Inicio personalizado; null vuelve al horario automático' }) @IsOptional() @IsDateString() activeFrom?: string | null;
  @ApiPropertyOptional({ description: 'Fin personalizado; null vuelve al horario automático' }) @IsOptional() @IsDateString() activeUntil?: string | null;
  @ApiPropertyOptional({ type: [String], description: 'Jornadas cubiertas (ids); vacío = todo el evento' }) @IsOptional() @IsArray() @ArrayMaxSize(60) @IsString({ each: true }) dayIds?: string[];
}

export class StaffInput extends StaffWindowInput {
  @ApiProperty() @IsString() userId: string;
  @ApiProperty() @IsIn(['SUPERVISOR','RECARGADOR','REFUND_OPERATOR']) role: string;
  @ApiPropertyOptional() @IsOptional() @IsIn(['ACCESOS','MANILLAS','AMBOS']) scope?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() businessId?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() storeId?: string;
}

export class BusinessInput {
  @ApiProperty() @IsString() businessId: string;
}

export class NewBusinessInput {
  @ApiProperty() @IsString() @IsNotEmpty({ message: 'Indica el nombre del negocio.' }) @MaxLength(255) name: string;
}

export class ReviewDto {
  @ApiProperty() @IsIn(['APPROVE','REJECT']) decision: string;
  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(1000) reason?: string;
}
