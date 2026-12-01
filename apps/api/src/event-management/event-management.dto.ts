import { IsDateString, IsEnum, IsInt, IsOptional, IsString, MaxLength, Min } from 'class-validator';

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
