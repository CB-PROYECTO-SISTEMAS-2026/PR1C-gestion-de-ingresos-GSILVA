import { IsString, MinLength, MaxLength } from 'class-validator';

export class RefundCredentialDto {
  @IsString() @MinLength(1) @MaxLength(255) credential!: string;
}
