import { InventoryMovementType, StockCondition } from '@prisma/client';
import { Transform, Type } from 'class-transformer';
import {
  IsBoolean,
  IsEnum,
  IsInt,
  IsOptional,
  IsString,
  IsUUID,
  Matches,
  Max,
  MaxLength,
  Min,
  MinLength,
  NotEquals,
} from 'class-validator';

const trimOptionalString = ({ value }: { value: unknown }) => {
  if (value === undefined || value === null) return undefined;
  if (typeof value !== 'string') return value;
  const trimmed = value.trim();
  return trimmed.length === 0 ? undefined : trimmed;
};

const toOptionalBoolean = ({ value }: { value: unknown }) => {
  if (value === undefined || value === null || value === '') return undefined;
  if (value === true || value === 'true') return true;
  if (value === false || value === 'false') return false;
  return value;
};

export class ListInventoryBalancesQueryDto {
  @IsOptional()
  @Transform(trimOptionalString)
  @IsString({ message: 'search debe ser texto.' })
  @MaxLength(120, { message: 'search no puede exceder 120 caracteres.' })
  search?: string;

  @IsOptional()
  @IsUUID('4', { message: 'categoryId debe ser un UUID válido.' })
  categoryId?: string;

  @IsOptional()
  @IsUUID('4', { message: 'brandId debe ser un UUID válido.' })
  brandId?: string;

  @IsOptional()
  @IsUUID('4', { message: 'sizeId debe ser un UUID válido.' })
  sizeId?: string;

  @IsOptional()
  @IsEnum(StockCondition, {
    message: 'stockCondition debe ser FULL, EMPTY, DAMAGED_LEAK o STANDARD.',
  })
  stockCondition?: StockCondition;

  @IsOptional()
  @Transform(toOptionalBoolean)
  @IsBoolean({ message: 'lowStockOnly debe ser booleano.' })
  lowStockOnly?: boolean;

  @IsOptional()
  @Type(() => Number)
  @IsInt({ message: 'lowStockThreshold debe ser un entero.' })
  @Min(0, { message: 'lowStockThreshold debe ser >= 0.' })
  @Max(10000, { message: 'lowStockThreshold no puede exceder 10000.' })
  lowStockThreshold?: number;

  @IsOptional()
  @Transform(toOptionalBoolean)
  @IsBoolean({ message: 'includeInactive debe ser booleano.' })
  includeInactive?: boolean;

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
}

export class ListInventoryKardexQueryDto {
  @IsOptional()
  @IsUUID('4', { message: 'productId debe ser un UUID válido.' })
  productId?: string;

  @IsOptional()
  @IsEnum(StockCondition, {
    message: 'stockCondition debe ser FULL, EMPTY, DAMAGED_LEAK o STANDARD.',
  })
  stockCondition?: StockCondition;

  @IsOptional()
  @IsEnum(InventoryMovementType, {
    message: 'movementType no es un tipo de movimiento de Kardex válido.',
  })
  movementType?: InventoryMovementType;

  @IsOptional()
  @IsUUID('4', { message: 'createdByUserId debe ser un UUID válido.' })
  createdByUserId?: string;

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
  @MaxLength(120, { message: 'search no puede exceder 120 caracteres.' })
  search?: string;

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
}

export class CreateInventoryAdjustmentDto {
  @IsUUID('4', { message: 'productId debe ser un UUID válido.' })
  productId!: string;

  @IsEnum(StockCondition, {
    message: 'stockCondition debe ser FULL, EMPTY, DAMAGED_LEAK o STANDARD.',
  })
  stockCondition!: StockCondition;

  @Type(() => Number)
  @IsInt({ message: 'quantityDelta debe ser un número entero.' })
  @NotEquals(0, { message: 'quantityDelta no puede ser cero.' })
  @Min(-100000, { message: 'quantityDelta excede el rango permitido.' })
  @Max(100000, { message: 'quantityDelta excede el rango permitido.' })
  quantityDelta!: number;

  @Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? value.trim() : value,
  )
  @IsString({ message: 'reason debe ser texto.' })
  @MinLength(5, {
    message: 'El motivo del ajuste es obligatorio (mínimo 5 caracteres).',
  })
  @MaxLength(500, { message: 'El motivo no puede exceder 500 caracteres.' })
  reason!: string;
}
