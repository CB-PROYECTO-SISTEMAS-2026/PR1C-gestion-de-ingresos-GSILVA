import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { IsArray, IsBoolean, IsDateString, IsEmail, IsHexColor, IsIn, IsInt, IsNotEmpty, IsNumber, IsOptional, IsString, MaxLength, Min, ValidateNested } from 'class-validator';

export class TicketTypeInput {
  @ApiProperty() @IsString() @IsNotEmpty() @MaxLength(100) name: string;
  @ApiPropertyOptional() @IsOptional() @IsString() description?: string;
  @ApiProperty() @IsNumber({ maxDecimalPlaces: 2 }) @Min(0) price: number;
  @ApiPropertyOptional() @IsOptional() @IsInt() @Min(1) quota?: number;
  @ApiPropertyOptional() @IsOptional() @IsDateString() saleStartAt?: string;
  @ApiPropertyOptional() @IsOptional() @IsDateString() saleEndAt?: string;
  @ApiPropertyOptional() @IsOptional() @IsBoolean() isActive?: boolean;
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
  @ApiProperty() @IsInt() @Min(1) maxCapacity: number;
  @ApiProperty() @IsIn(['PHYSICAL_WRISTBAND','VIRTUAL_QR']) accessMode: string;
  @ApiPropertyOptional() @IsOptional() @IsDateString() wristbandCutoffAt?: string;
  @ApiPropertyOptional() @IsOptional() @IsHexColor() primaryColor?: string;
  @ApiPropertyOptional() @IsOptional() @IsHexColor() accentColor?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() logoAssetId?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() bannerAssetId?: string;
  @ApiProperty({ type: [TicketTypeInput] }) @IsArray() @ValidateNested({ each: true }) @Type(() => TicketTypeInput) ticketTypes: TicketTypeInput[];
  @ApiPropertyOptional({ type: [String] }) @IsOptional() @IsArray() @IsString({ each: true }) businessIds?: string[];
  @ApiPropertyOptional({ type: [String] }) @IsOptional() @IsArray() @IsString({ each: true }) storeIds?: string[];
  @ApiPropertyOptional({ type: [String] }) @IsOptional() @IsArray() @IsString({ each: true }) organizerUserIds?: string[];
  @ApiPropertyOptional({ type: () => StaffInput, isArray: true }) @IsOptional() @IsArray() @ValidateNested({ each: true }) @Type(() => StaffInput) staff?: StaffInput[];
}

export class UpdateEventDto {
  @ApiPropertyOptional() @IsOptional() @IsString() @IsNotEmpty() @MaxLength(255) name?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() description?: string;
  @ApiPropertyOptional() @IsOptional() @IsDateString() startAt?: string;
  @ApiPropertyOptional() @IsOptional() @IsDateString() endAt?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() location?: string;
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
  @ApiPropertyOptional() @IsOptional() @IsIn(['PROGRAMADO','ACTIVO','FINALIZADO','CANCELADO']) status?: string;
}

export class StaffInput {
  @ApiProperty() @IsString() userId: string;
  @ApiProperty() @IsIn(['ORGANIZER','SUPERVISOR','RECARGADOR','BUSINESS_USER','HELPER','REFUND_OPERATOR']) role: string;
  @ApiPropertyOptional() @IsOptional() @IsIn(['ACCESOS','MANILLAS']) scope?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() businessId?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() storeId?: string;
}

export class BusinessInput {
  @ApiProperty() @IsString() businessId: string;
  @ApiProperty({ type: [String] }) @IsArray() @IsString({ each: true }) storeIds: string[];
}

export class ReviewDto {
  @ApiProperty() @IsIn(['APPROVE','REJECT']) decision: string;
  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(1000) reason?: string;
}
