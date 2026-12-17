import {
  CashDirection,
  CashMovementType,
  CashSessionStatus,
  Currency,
  PaymentMethod,
  PaymentStatus,
} from '@prisma/client';
import { Transform, Type } from 'class-transformer';
import {
  ArrayMaxSize,
  IsArray,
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

const trimNullableString = ({ value }: { value: unknown }) => {
  if (value === undefined || value === null) return value;
  if (typeof value !== 'string') return value;
  const trimmed = value.trim();
  return trimmed.length === 0 ? null : trimmed;
};

const normalizeDecimalString = ({ value }: { value: unknown }) => {
  if (value === undefined || value === null) return value;
  if (typeof value === 'number') {
    return Number.isFinite(value) ? String(value) : value;
  }
  if (typeof value !== 'string') return value;
  return value.trim();
};

const normalizeOptionalDecimalString = ({ value }: { value: unknown }) => {
  if (value === undefined || value === null) return undefined;
  if (typeof value === 'number') {
    return Number.isFinite(value) ? String(value) : value;
  }
  if (typeof value !== 'string') return value;
  const trimmed = value.trim();
  return trimmed.length === 0 ? undefined : trimmed;
};

export class OpenCashSessionDto {
  @IsUUID('4', { message: 'cashRegisterId debe ser un UUID válido.' })
  cashRegisterId!: string;

  @Transform(normalizeDecimalString)
  @IsString({ message: 'openingCashNio debe ser un monto decimal válido.' })
  @Matches(/^\d{1,10}(\.\d{1,2})?$/, {
    message:
      'openingCashNio debe ser un decimal no negativo con hasta 2 decimales.',
  })
  openingCashNio!: string;

  @Transform(normalizeDecimalString)
  @IsString({ message: 'openingCashUsd debe ser un monto decimal válido.' })
  @Matches(/^\d{1,10}(\.\d{1,2})?$/, {
    message:
      'openingCashUsd debe ser un decimal no negativo con hasta 2 decimales.',
  })
  openingCashUsd!: string;

  @IsOptional()
  @Transform(trimNullableString)
  @IsString({ message: 'notes debe ser texto.' })
  @MaxLength(500, { message: 'notes no puede exceder 500 caracteres.' })
  notes?: string | null;
}

export class CurrentCashSessionQueryDto {
  @IsOptional()
  @IsUUID('4', { message: 'cashRegisterId debe ser un UUID válido.' })
  cashRegisterId?: string;
}

export class ListCashSessionsQueryDto {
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
  @IsUUID('4', { message: 'cashRegisterId debe ser un UUID válido.' })
  cashRegisterId?: string;

  @IsOptional()
  @IsEnum(CashSessionStatus, {
    message: 'status debe ser OPEN o CLOSED.',
  })
  status?: CashSessionStatus;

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

export class CloseCashSessionDto {
  @Transform(normalizeDecimalString)
  @IsString({ message: 'countedCashNio debe ser un monto decimal válido.' })
  @Matches(/^\d{1,10}(\.\d{1,2})?$/, {
    message:
      'countedCashNio debe ser un decimal no negativo con hasta 2 decimales.',
  })
  countedCashNio!: string;

  @Transform(normalizeDecimalString)
  @IsString({ message: 'countedCashUsd debe ser un monto decimal válido.' })
  @Matches(/^\d{1,10}(\.\d{1,2})?$/, {
    message:
      'countedCashUsd debe ser un decimal no negativo con hasta 2 decimales.',
  })
  countedCashUsd!: string;

  @Transform(normalizeDecimalString)
  @IsString({ message: 'countedDebitPosNio debe ser un monto decimal válido.' })
  @Matches(/^\d{1,10}(\.\d{1,2})?$/, {
    message:
      'countedDebitPosNio debe ser un decimal no negativo con hasta 2 decimales.',
  })
  countedDebitPosNio!: string;

  @Transform(normalizeDecimalString)
  @IsString({ message: 'countedDebitPosUsd debe ser un monto decimal válido.' })
  @Matches(/^\d{1,10}(\.\d{1,2})?$/, {
    message:
      'countedDebitPosUsd debe ser un decimal no negativo con hasta 2 decimales.',
  })
  countedDebitPosUsd!: string;

  @IsOptional()
  @Transform(trimNullableString)
  @IsString({ message: 'notes debe ser texto.' })
  @MaxLength(500, { message: 'notes no puede exceder 500 caracteres.' })
  notes?: string | null;
}

export class RecordPaymentDto {
  @IsUUID('4', { message: 'orderId debe ser un UUID válido.' })
  orderId!: string;

  @IsUUID('4', { message: 'cashSessionId debe ser un UUID válido.' })
  cashSessionId!: string;

  @IsEnum(PaymentMethod, {
    message:
      'paymentMethod debe ser CASH_NIO, CASH_USD, DEBIT_POS_NIO o DEBIT_POS_USD.',
  })
  paymentMethod!: PaymentMethod;

  @IsOptional()
  @IsEnum(Currency, { message: 'currency debe ser NIO o USD.' })
  currency?: Currency;

  @IsOptional()
  @Transform(normalizeOptionalDecimalString)
  @IsString({ message: 'amountOriginal debe ser un monto decimal válido.' })
  @Matches(/^\d{1,10}(\.\d{1,2})?$/, {
    message:
      'amountOriginal debe ser un decimal positivo con hasta 2 decimales.',
  })
  amountOriginal?: string;

  @IsOptional()
  @Transform(trimNullableString)
  @IsString({ message: 'posReference debe ser texto.' })
  @MaxLength(80, {
    message: 'posReference no puede exceder 80 caracteres.',
  })
  posReference?: string | null;

  @IsOptional()
  @IsUUID('4', { message: 'driverCashSettlementId debe ser un UUID válido.' })
  driverCashSettlementId?: string;
}

export class VoidPaymentDto {
  @Transform(trimString)
  @IsString({ message: 'reason debe ser texto.' })
  @IsNotEmpty({ message: 'El motivo de anulación del cobro es obligatorio.' })
  @MinLength(5, {
    message: 'El motivo de anulación debe tener al menos 5 caracteres.',
  })
  @MaxLength(500, { message: 'reason no puede exceder 500 caracteres.' })
  reason!: string;
}

export class ListPaymentsQueryDto {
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
  @IsUUID('4', { message: 'cashSessionId debe ser un UUID válido.' })
  cashSessionId?: string;

  @IsOptional()
  @IsUUID('4', { message: 'orderId debe ser un UUID válido.' })
  orderId?: string;

  @IsOptional()
  @IsEnum(PaymentMethod, {
    message:
      'paymentMethod debe ser CASH_NIO, CASH_USD, DEBIT_POS_NIO o DEBIT_POS_USD.',
  })
  paymentMethod?: PaymentMethod;

  @IsOptional()
  @IsEnum(PaymentStatus, {
    message: 'status debe ser RECORDED o VOIDED.',
  })
  status?: PaymentStatus;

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

  @IsOptional()
  @Transform(trimOptionalString)
  @IsString({ message: 'search debe ser texto.' })
  @MaxLength(160, { message: 'search no puede exceder 160 caracteres.' })
  search?: string;
}

export class CreateCashMovementDto {
  @IsUUID('4', { message: 'cashSessionId debe ser un UUID válido.' })
  cashSessionId!: string;

  @IsEnum(CashMovementType, {
    message: 'movementType no es un tipo de movimiento de caja válido.',
  })
  movementType!: CashMovementType;

  @IsEnum(Currency, { message: 'currency debe ser NIO o USD.' })
  currency!: Currency;

  @IsEnum(CashDirection, { message: 'direction debe ser IN o OUT.' })
  direction!: CashDirection;

  @Transform(normalizeDecimalString)
  @IsString({ message: 'amountOriginal debe ser un monto decimal válido.' })
  @Matches(/^\d{1,10}(\.\d{1,2})?$/, {
    message:
      'amountOriginal debe ser un decimal positivo con hasta 2 decimales.',
  })
  amountOriginal!: string;

  @IsOptional()
  @Transform(trimNullableString)
  @IsString({ message: 'referenceType debe ser texto.' })
  @MaxLength(40, { message: 'referenceType no puede exceder 40 caracteres.' })
  referenceType?: string | null;

  @IsOptional()
  @IsUUID('4', { message: 'referenceId debe ser un UUID válido.' })
  referenceId?: string;

  @Transform(trimString)
  @IsString({ message: 'notes debe ser texto.' })
  @IsNotEmpty({ message: 'La descripción o motivo del movimiento es obligatoria.' })
  @MinLength(3, {
    message: 'La descripción del movimiento debe tener al menos 3 caracteres.',
  })
  @MaxLength(500, { message: 'notes no puede exceder 500 caracteres.' })
  notes!: string;
}

export class ListCashMovementsQueryDto {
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
  @IsUUID('4', { message: 'cashSessionId debe ser un UUID válido.' })
  cashSessionId?: string;

  @IsOptional()
  @IsEnum(CashMovementType, {
    message: 'movementType no es válido.',
  })
  movementType?: CashMovementType;

  @IsOptional()
  @IsEnum(Currency, { message: 'currency debe ser NIO o USD.' })
  currency?: Currency;
}

export class CreateDriverCashSettlementDto {
  @IsUUID('4', { message: 'cashSessionId debe ser un UUID válido.' })
  cashSessionId!: string;

  @IsUUID('4', { message: 'driverId debe ser un UUID válido.' })
  driverId!: string;

  @Transform(normalizeDecimalString)
  @IsString({ message: 'receivedCashNio debe ser un monto decimal válido.' })
  @Matches(/^\d{1,10}(\.\d{1,2})?$/, {
    message:
      'receivedCashNio debe ser un decimal no negativo con hasta 2 decimales.',
  })
  receivedCashNio!: string;

  @Transform(normalizeDecimalString)
  @IsString({ message: 'receivedCashUsd debe ser un monto decimal válido.' })
  @Matches(/^\d{1,10}(\.\d{1,2})?$/, {
    message:
      'receivedCashUsd debe ser un decimal no negativo con hasta 2 decimales.',
  })
  receivedCashUsd!: string;

  @Transform(normalizeDecimalString)
  @IsString({
    message: 'receivedPosVouchersNio debe ser un monto decimal válido.',
  })
  @Matches(/^\d{1,10}(\.\d{1,2})?$/, {
    message:
      'receivedPosVouchersNio debe ser un decimal no negativo con hasta 2 decimales.',
  })
  receivedPosVouchersNio!: string;

  @Transform(normalizeDecimalString)
  @IsString({
    message: 'receivedPosVouchersUsd debe ser un monto decimal válido.',
  })
  @Matches(/^\d{1,10}(\.\d{1,2})?$/, {
    message:
      'receivedPosVouchersUsd debe ser un decimal no negativo con hasta 2 decimales.',
  })
  receivedPosVouchersUsd!: string;

  @IsOptional()
  @IsArray({ message: 'paymentIds debe ser una lista de UUIDs.' })
  @ArrayMaxSize(200, {
    message: 'No se pueden vincular más de 200 cobros en una sola rendición.',
  })
  @IsUUID('4', { each: true, message: 'Cada paymentId debe ser un UUID válido.' })
  paymentIds?: string[];

  @IsOptional()
  @Transform(trimNullableString)
  @IsString({ message: 'notes debe ser texto.' })
  @MaxLength(500, { message: 'notes no puede exceder 500 caracteres.' })
  notes?: string | null;
}

export class ListDriverCashSettlementsQueryDto {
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
  @IsUUID('4', { message: 'cashSessionId debe ser un UUID válido.' })
  cashSessionId?: string;

  @IsOptional()
  @IsUUID('4', { message: 'driverId debe ser un UUID válido.' })
  driverId?: string;
}
