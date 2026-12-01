import { IsIn, IsInt, IsNumber, IsString, Max, MaxLength, Min, MinLength } from 'class-validator';

export class WalletAdjustmentDto {
  @IsInt() @Min(1) userId!: number;
  @IsIn(['CREDITO', 'DEBITO']) direction!: 'CREDITO' | 'DEBITO';
  @IsNumber({ maxDecimalPlaces: 2 }) @Min(0.01) @Max(1000000) amount!: number;
  @IsString() @MinLength(3) @MaxLength(255) reason!: string;
}
