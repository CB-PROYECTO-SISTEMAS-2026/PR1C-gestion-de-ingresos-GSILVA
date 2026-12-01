import { Type } from 'class-transformer';
import { IsDateString, IsEmail, IsEnum, IsInt, IsNumber, IsOptional, IsString, Matches, MaxLength, Min } from 'class-validator';

export enum EventAccessMode { VIRTUAL_QR = 'VIRTUAL_QR', PHYSICAL_WRISTBAND = 'PHYSICAL_WRISTBAND' }

export class CreateEventDto {
  @IsString() @MaxLength(255) name!: string;
  @IsString() @MaxLength(20000) description!: string;
  @IsString() @MaxLength(255) organizationName!: string;
  @IsDateString() startAt!: string;
  @IsDateString() endAt!: string;
  @IsString() @MaxLength(255) location!: string;
  @IsInt() @Min(1) maxCapacity!: number;
  @IsEnum(EventAccessMode) accessMode!: EventAccessMode;
}

export class UpdateEventDto {
  @IsOptional() @IsString() @MaxLength(255) name?: string;
  @IsOptional() @IsString() @MaxLength(20000) description?: string;
  @IsOptional() @IsDateString() startAt?: string;
  @IsOptional() @IsDateString() endAt?: string;
  @IsOptional() @IsString() @MaxLength(255) location?: string;
  @IsOptional() @IsInt() @Min(1) maxCapacity?: number;
  @IsOptional() @IsEnum(EventAccessMode) accessMode?: EventAccessMode;
}

export class TicketTypeDto {
  @IsString() @MaxLength(100) name!: string;
  @IsOptional() @IsString() @MaxLength(5000) description?: string;
  @Type(() => Number) @IsNumber({ maxDecimalPlaces: 2 }) @Min(0) price!: number;
  @Type(() => Number) @IsInt() @Min(1) quota!: number;
}

export class UpdateTicketTypeDto {
  @IsOptional() @IsString() @MaxLength(100) name?: string;
  @IsOptional() @IsString() @MaxLength(5000) description?: string;
  @IsOptional() @Type(() => Number) @IsNumber({ maxDecimalPlaces: 2 }) @Min(0) price?: number;
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) quota?: number;
}

export class AssignOrganizerDto {
  @IsEmail() @MaxLength(255) email!: string;
}

export class AssignBusinessDto {
  @IsString() @Matches(/^\d+$/) businessId!: string;
}

export class AssignHelperDto {
  @IsEmail() @MaxLength(255) email!: string;
  @IsString() @Matches(/^\d+$/) storeId!: string;
}
