import { IsIn, IsNotEmpty, IsString, MaxLength } from 'class-validator';

export class AccessTransitionDto {
  @IsString() @IsNotEmpty() @MaxLength(2048) token!: string;
  @IsIn(['ENTRY', 'EXIT']) action!: 'ENTRY' | 'EXIT';
}
