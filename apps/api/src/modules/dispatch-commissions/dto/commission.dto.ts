import {
  CommissionEntryStatus,
  CommissionSettlementStatus,
} from '@prisma/client';
import { Transform, Type } from 'class-transformer';
import {
  ArrayMaxSize,
  IsArray,
  IsBoolean,
  IsEnum,
  IsInt,
  IsNotEmpty,
  IsOptional,
  IsString,
  IsUUID,
  Matches,
  Max,
  MaxLength,
  Min,
  MinLength,
} from 'class-validator';

const trimString = ({ value }: { value: unknown }) =>
  typeof value === 'string' ? value.trim() : value;

const trimOptionalString = ({ value }: { value: unknown }) => {
  if (value === undefined || value === null) return value;
  if (typeof value !== 'string') return value;
  const trimmed = value.trim();
  return trimmed.length === 0 ? undefined : trimmed;
};

const normalizeSignedDecimalInput = ({ value }: { value: unknown }) => {
  if (value === undefined || value === null) return value;
  if (typeof value === 'number') {
    return Number.isFinite(value) ? String(value) : value;
  }
  if (typeof value !== 'string') return value;
  return value.trim();
};

const parseOptionalBoolean = ({ value }: { value: unknown }) => {
  if (value === undefined || value === null || value === '') return undefined;
  if (typeof value === 'boolean') return value;
  if (value === 'true' || value === '1') return true;
  if (value === 'false' || value === '0') return false;
  return value;
};

export class ListCommissionEntriesQueryDto {
  @IsOptional()
  @Type(() => Number)
  @IsInt({ message: 'page debe ser un entero.' })
  @Min(1, { message: 'page debe ser >= 1.' })
  page?: number;

  @IsOptional()
  @Type(() => Number)
  @IsInt({ message: 'limit debe ser un entero.' })
  @Min(1, { message: 'limit debe ser >= 1.' })
  @Max(100, { message: 'limit no puede exceder 100.' })
  limit?: number;

  @IsOptional()
  @IsUUID('4', { message: 'driverId debe ser un UUID válido.' })
  driverId?: string;

  @IsOptional()
  @IsEnum(CommissionEntryStatus, {
    message: 'status no es un estado de comisión válido.',
  })
  status?: CommissionEntryStatus;

  @IsOptional()
  @IsUUID('4', { message: 'settlementId debe ser un UUID válido.' })
  settlementId?: string;

  @IsOptional()
  @Transform(parseOptionalBoolean)
  @IsBoolean({ message: 'unsettledOnly debe ser booleano.' })
  unsettledOnly?: boolean;

  @IsOptional()
  @Transform(trimOptionalString)
  @Matches(/^\d{4}-\d{2}-\d{2}$/, {
    message: 'dateFrom debe tener formato YYYY-MM-DD.',
  })
  dateFrom?: string;

  @IsOptional()
  @Transform(trimOptionalString)
  @Matches(/^\d{4}-\d{2}-\d{2}$/, {
    message: 'dateTo debe tener formato YYYY-MM-DD.',
  })
  dateTo?: string;
}

export class ListCommissionSettlementsQueryDto {
  @IsOptional()
  @Type(() => Number)
  @IsInt({ message: 'page debe ser un entero.' })
  @Min(1, { message: 'page debe ser >= 1.' })
  page?: number;

  @IsOptional()
  @Type(() => Number)
  @IsInt({ message: 'limit debe ser un entero.' })
  @Min(1, { message: 'limit debe ser >= 1.' })
  @Max(100, { message: 'limit no puede exceder 100.' })
  limit?: number;

  @IsOptional()
  @IsUUID('4', { message: 'driverId debe ser un UUID válido.' })
  driverId?: string;

  @IsOptional()
  @IsEnum(CommissionSettlementStatus, {
    message: 'status debe ser DRAFT, SETTLED o VOIDED.',
  })
  status?: CommissionSettlementStatus;

  @IsOptional()
  @Transform(trimOptionalString)
  @Matches(/^\d{4}-\d{2}-\d{2}$/, {
    message: 'dateFrom debe tener formato YYYY-MM-DD.',
  })
  dateFrom?: string;

  @IsOptional()
  @Transform(trimOptionalString)
  @Matches(/^\d{4}-\d{2}-\d{2}$/, {
    message: 'dateTo debe tener formato YYYY-MM-DD.',
  })
  dateTo?: string;
}

export class ListCommissionAdjustmentsQueryDto {
  @IsOptional()
  @Type(() => Number)
  @IsInt({ message: 'page debe ser un entero.' })
  @Min(1, { message: 'page debe ser >= 1.' })
  page?: number;

  @IsOptional()
  @Type(() => Number)
  @IsInt({ message: 'limit debe ser un entero.' })
  @Min(1, { message: 'limit debe ser >= 1.' })
  @Max(100, { message: 'limit no puede exceder 100.' })
  limit?: number;

  @IsOptional()
  @IsUUID('4', { message: 'driverId debe ser un UUID válido.' })
  driverId?: string;

  @IsOptional()
  @IsUUID('4', { message: 'settlementId debe ser un UUID válido.' })
  settlementId?: string;

  @IsOptional()
  @Transform(trimOptionalString)
  @Matches(/^\d{4}-\d{2}-\d{2}$/, {
    message: 'dateFrom debe tener formato YYYY-MM-DD.',
  })
  dateFrom?: string;

  @IsOptional()
  @Transform(trimOptionalString)
  @Matches(/^\d{4}-\d{2}-\d{2}$/, {
    message: 'dateTo debe tener formato YYYY-MM-DD.',
  })
  dateTo?: string;
}

export class PrepareCommissionSettlementDto {
  @IsUUID('4', { message: 'driverId debe ser un UUID válido.' })
  driverId!: string;

  @Transform(trimString)
  @Matches(/^\d{4}-\d{2}-\d{2}$/, {
    message: 'periodStart debe tener formato YYYY-MM-DD.',
  })
  periodStart!: string;

  @Transform(trimString)
  @Matches(/^\d{4}-\d{2}-\d{2}$/, {
    message: 'periodEnd debe tener formato YYYY-MM-DD.',
  })
  periodEnd!: string;

  @IsOptional()
  @IsArray({ message: 'entryIds debe ser una lista de UUIDs.' })
  @ArrayMaxSize(500, { message: 'No se pueden incluir más de 500 entradas por corte.' })
  @IsUUID('4', { each: true, message: 'Cada entryId debe ser un UUID válido.' })
  entryIds?: string[];

  @IsOptional()
  @IsArray({ message: 'adjustmentIds debe ser una lista de UUIDs.' })
  @ArrayMaxSize(100, { message: 'No se pueden incluir más de 100 ajustes por corte.' })
  @IsUUID('4', {
    each: true,
    message: 'Cada adjustmentId debe ser un UUID válido.',
  })
  adjustmentIds?: string[];
}

export class SettleCommissionSettlementDto {
  @IsOptional()
  @IsBoolean({ message: 'confirmSettlement debe ser booleano.' })
  confirmSettlement?: boolean;
}

export class VoidCommissionSettlementDto {
  @IsOptional()
  @Transform(trimOptionalString)
  @IsString({ message: 'reason debe ser texto.' })
  @MinLength(5, {
    message: 'Si indicas un motivo de anulación, debe tener al menos 5 caracteres.',
  })
  @MaxLength(500, { message: 'reason no puede exceder 500 caracteres.' })
  reason?: string;
}

export class CreateCommissionAdjustmentDto {
  @IsUUID('4', { message: 'driverId debe ser un UUID válido.' })
  driverId!: string;

  @IsOptional()
  @IsUUID('4', { message: 'commissionEntryId debe ser un UUID válido.' })
  commissionEntryId?: string;

  @IsOptional()
  @IsUUID('4', { message: 'settlementId debe ser un UUID válido.' })
  settlementId?: string;

  @Transform(normalizeSignedDecimalInput)
  @IsString({ message: 'amountNio debe ser un monto decimal en texto.' })
  @Matches(/^-?\d{1,10}(\.\d{1,2})?$/, {
    message:
      'amountNio debe ser un decimal exacto (positivo o negativo) con hasta 2 decimales.',
  })
  amountNio!: string;

  @Transform(trimString)
  @IsString({ message: 'reason debe ser texto.' })
  @IsNotEmpty({ message: 'El motivo del ajuste es obligatorio.' })
  @MinLength(5, {
    message: 'El motivo del ajuste debe tener al menos 5 caracteres.',
  })
  @MaxLength(500, { message: 'El motivo del ajuste no puede exceder 500 caracteres.' })
  reason!: string;
}
