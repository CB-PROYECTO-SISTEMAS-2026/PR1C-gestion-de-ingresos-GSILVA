import { IsIn, IsOptional, IsString, Matches, MaxLength, MinLength } from 'class-validator';

export class CreateSupportDto {
  @IsIn(['TICKET', 'WALLET', 'PAYMENT', 'ACCESS', 'PURCHASE', 'PHOTO', 'SETTLEMENT', 'OTHER'], { message: 'Elige una categoría.' }) category: string;
  @IsString() @MinLength(4, { message: 'El asunto debe tener al menos 4 caracteres.' }) @MaxLength(200) subject: string;
  @IsString() @MinLength(10, { message: 'Describe el problema con al menos 10 caracteres.' }) @MaxLength(5000) description: string;
  @IsOptional() @IsString() @Matches(/^\d+$/) eventId?: string;
}

export class UpdateSupportDto {
  @IsIn(['OPEN', 'IN_REVIEW', 'RESOLVED', 'CLOSED']) status: string;
  @IsOptional() @IsString() @MaxLength(5000) adminNote?: string;
}

export class AuthorizePhotoDto {
  @IsString() @MinLength(5, { message: 'Indica el motivo de la autorización.' }) @MaxLength(255) reason: string;
}
