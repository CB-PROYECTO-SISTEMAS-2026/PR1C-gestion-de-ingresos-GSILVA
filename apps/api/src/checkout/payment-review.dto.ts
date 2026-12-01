import { IsBoolean, IsOptional, IsString, MaxLength } from 'class-validator';

export class ReviewPaymentDto {
  @IsBoolean() approved!: boolean;
  @IsOptional() @IsString() @MaxLength(500) rejectionReason?: string;
}
