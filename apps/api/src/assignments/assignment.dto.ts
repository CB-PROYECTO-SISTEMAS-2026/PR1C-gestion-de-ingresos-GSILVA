import { IsIn, IsOptional, IsString, Matches } from 'class-validator';

export const EVENT_ROLES = ['ORGANIZER', 'SUPERVISOR', 'RECARGADOR', 'BUSINESS_USER', 'HELPER', 'REFUND_OPERATOR'] as const;
export const SUPERVISOR_SCOPES = ['ACCESOS', 'MANILLAS', 'AMBOS'] as const;

export class CreateAssignmentDto {
  @IsString() @Matches(/^\d+$/)
  userId!: string;

  @IsString() @Matches(/^\d+$/)
  eventId!: string;

  @IsIn(EVENT_ROLES)
  role!: (typeof EVENT_ROLES)[number];

  @IsOptional() @IsIn(SUPERVISOR_SCOPES)
  scope?: (typeof SUPERVISOR_SCOPES)[number];

  @IsOptional() @IsString() @Matches(/^\d{4}-\d{2}-\d{2}T/)
  startDate?: string;

  @IsOptional() @IsString() @Matches(/^\d{4}-\d{2}-\d{2}T/)
  endDate?: string | null;
}

export class UpdateAssignmentDto {
  @IsOptional() @IsIn(EVENT_ROLES)
  role?: (typeof EVENT_ROLES)[number];

  @IsOptional() @IsIn(SUPERVISOR_SCOPES)
  scope?: (typeof SUPERVISOR_SCOPES)[number];

  @IsOptional() @IsString() @Matches(/^\d{4}-\d{2}-\d{2}T/)
  startDate?: string;

  @IsOptional() @IsString() @Matches(/^\d{4}-\d{2}-\d{2}T/)
  endDate?: string | null;
}
