import { IsNumberString, IsString, IsUUID, MaxLength, MinLength } from 'class-validator';

export class WalletRechargeDto {
  @IsString() @MinLength(1) @MaxLength(2048) token!: string;
  @IsNumberString({ no_symbols: false }) amount!: string;
  @IsUUID() requestId!: string;
}
