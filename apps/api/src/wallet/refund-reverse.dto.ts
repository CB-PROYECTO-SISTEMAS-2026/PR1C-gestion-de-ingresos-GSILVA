import { IsBoolean } from 'class-validator';

export class RefundReverseDto {
  @IsBoolean() cashReceivedBack!: boolean;
}
