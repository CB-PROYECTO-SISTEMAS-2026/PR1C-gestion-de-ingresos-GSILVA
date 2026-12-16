import { Transform } from 'class-transformer';
import { IsBoolean, IsEmail, IsNotEmpty, IsOptional, IsString, Matches, MaxLength, MinLength } from 'class-validator';
import { ApiProperty } from '@nestjs/swagger';

export class RegisterDto {
  @ApiProperty({ required: false }) @IsString() @IsOptional() inviteToken?: string;
  @ApiProperty() @IsString({ message: 'El nombre es obligatorio.' }) @IsNotEmpty({ message: 'El nombre es obligatorio.' }) @MaxLength(100) firstName: string;
  @ApiProperty() @IsString({ message: 'El apellido es obligatorio.' }) @IsNotEmpty({ message: 'El apellido es obligatorio.' }) @MaxLength(100) lastName: string;
  @ApiProperty() @IsEmail({}, { message: 'Ingresa un correo válido.' }) email: string;
  // Formato flexible (complemento, extensión, extranjeros); la normalización y validación final ocurren en el servicio.
  @ApiProperty() @IsString({ message: 'El CI es obligatorio.' }) @IsNotEmpty({ message: 'El CI es obligatorio.' }) @MaxLength(30, { message: 'El CI es demasiado largo.' }) documentNumber: string;
  @ApiProperty() @Matches(/^\+?[0-9\s-]{7,20}$/, { message: 'Ingresa un teléfono válido.' }) phone: string;
  @ApiProperty() @MinLength(8, { message: 'La contraseña debe tener al menos 8 caracteres.' })
  @Matches(/^(?=.*[A-Z])(?=.*[a-z])(?=.*\d).+$/, { message: 'La contraseña debe incluir mayúscula, minúscula y número.' }) password: string;
  @ApiProperty() @IsString() confirmPassword: string;
  @ApiProperty() @Transform(({ value }) => value === true || value === 'true') @IsBoolean({ message: 'Debes aceptar los términos y condiciones.' }) termsAccepted: boolean;
}

export class LoginDto {
  @ApiProperty() @IsEmail({}, { message: 'Ingresa un correo válido.' }) email: string;
  @ApiProperty() @IsString() @IsNotEmpty({ message: 'La contraseña es obligatoria.' }) password: string;
}
export class ForgotPasswordDto { @ApiProperty() @IsEmail({}, { message: 'Ingresa un correo válido.' }) email: string; }
export class ResetPasswordDto {
  @ApiProperty() @IsString() @IsNotEmpty() token: string;
  @ApiProperty() @MinLength(8, { message: 'La contraseña debe tener al menos 8 caracteres.' })
  @Matches(/^(?=.*[A-Z])(?=.*[a-z])(?=.*\d).+$/, { message: 'La contraseña debe incluir mayúscula, minúscula y número.' }) password: string;
  @ApiProperty() @IsString() confirmPassword: string;
}
export class SelectContextDto { @ApiProperty() @IsString() assignmentId: string; }
export class ClaimInvitationDto { @ApiProperty() @IsString() @Matches(/^[a-f0-9]{64}$/i, { message: 'El enlace de invitación no es válido.' }) token: string; }
