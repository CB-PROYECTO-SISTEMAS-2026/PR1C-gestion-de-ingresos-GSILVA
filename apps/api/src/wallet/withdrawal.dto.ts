import { IsIn, IsString, Matches } from 'class-validator';

export class WithdrawalDto {
  @IsString() @Matches(/^\d+$/) eventId!: string;
  @IsIn(['EFECTIVO', 'TRANSFERENCIA']) method!: 'EFECTIVO' | 'TRANSFERENCIA';
}
