import { IsIn } from 'class-validator';
export class UpdateAccessModeDto { @IsIn(['PHYSICAL_WRISTBAND','VIRTUAL_QR']) accessMode!: 'PHYSICAL_WRISTBAND'|'VIRTUAL_QR'; }
