import { PurchaseStatus } from '@prisma/client';
import { Transform, Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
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
  ValidateNested,
} from 'class-validator';

const trimOptionalString = ({ value }: { value: unknown }) => {
  if (value === undefined || value === null) return undefined;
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

const toOptionalBoolean = ({ value }: { value: unknown }) => {
  if (value === undefined || value === null || value === '') return undefined;
  if (value === true || value === 'true') return true;
  if (value === false || value === 'false') return false;
  return value;
};

export class ListSuppliersQueryDto {
  @IsOptional()
  @Transform(trimOptionalString)
  @IsString({ message: 'search debe ser texto.' })
  @MaxLength(120, { message: 'search no puede exceder 120 caracteres.' })
  search?: string;

  @IsOptional()
  @IsUUID('4', { message: 'brandId debe ser un UUID válido.' })
  brandId?: string;

  @IsOptional()
  @Transform(toOptionalBoolean)
  @IsBoolean({ message: 'isActive debe ser booleano.' })
  isActive?: boolean;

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

export class CreateSupplierDto {
  @Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? value.trim() : value,
  )
  @IsString({ message: 'name debe ser texto.' })
  @MinLength(2, { message: 'El nombre del proveedor debe tener al menos 2 caracteres.' })
  @MaxLength(160, { message: 'El nombre del proveedor no puede exceder 160 caracteres.' })
  name!: string;

  @IsOptional()
  @IsUUID('4', { message: 'brandId debe ser un UUID válido.' })
  brandId?: string | null;

  @IsOptional()
  @Transform(trimNullableString)
  @IsString({ message: 'phone debe ser texto.' })
  @MaxLength(30, { message: 'El teléfono no puede exceder 30 caracteres.' })
  phone?: string | null;

  @IsOptional()
  @Transform(trimNullableString)
  @IsString({ message: 'notes debe ser texto.' })
  @MaxLength(500, { message: 'Las notas no pueden exceder 500 caracteres.' })
  notes?: string | null;
}

export class UpdateSupplierDto {
  @IsOptional()
  @Transform(trimOptionalString)
  @IsString({ message: 'name debe ser texto.' })
  @MinLength(2, { message: 'El nombre del proveedor debe tener al menos 2 caracteres.' })
  @MaxLength(160, { message: 'El nombre del proveedor no puede exceder 160 caracteres.' })
  name?: string;

  @IsOptional()
  @IsUUID('4', { message: 'brandId debe ser un UUID válido.' })
  brandId?: string | null;

  @IsOptional()
  @Transform(trimNullableString)
  @IsString({ message: 'phone debe ser texto.' })
  @MaxLength(30, { message: 'El teléfono no puede exceder 30 caracteres.' })
  phone?: string | null;

  @IsOptional()
  @Transform(trimNullableString)
  @IsString({ message: 'notes debe ser texto.' })
  @MaxLength(500, { message: 'Las notas no pueden exceder 500 caracteres.' })
  notes?: string | null;

  @IsOptional()
  @IsBoolean({ message: 'isActive debe ser booleano.' })
  isActive?: boolean;
}

export class ListPurchasesQueryDto {
  @IsOptional()
  @IsEnum(PurchaseStatus, {
    message: 'status debe ser DRAFT, CONFIRMED o VOIDED.',
  })
  status?: PurchaseStatus;

  @IsOptional()
  @IsUUID('4', { message: 'supplierId debe ser un UUID válido.' })
  supplierId?: string;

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

export class CreatePurchaseItemDto {
  @IsUUID('4', { message: 'productId debe ser un UUID válido.' })
  productId!: string;

  @Type(() => Number)
  @IsInt({ message: 'quantityReceived debe ser un entero.' })
  @Min(1, { message: 'quantityReceived debe ser >= 1.' })
  @Max(100000, { message: 'quantityReceived excede el límite permitido.' })
  quantityReceived!: number;

  @IsOptional()
  @Type(() => Number)
  @IsInt({ message: 'emptiesReturnedToSupplier debe ser un entero.' })
  @Min(0, { message: 'emptiesReturnedToSupplier no puede ser negativo.' })
  @Max(100000, { message: 'emptiesReturnedToSupplier excede el límite permitido.' })
  emptiesReturnedToSupplier?: number;

  @Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? value.trim() : value,
  )
  @IsString({
    message: 'unitCostNio debe enviarse como monto decimal en texto (ej. "410.00").',
  })
  @Matches(/^\d+(?:\.\d{1,2})?$/, {
    message: 'unitCostNio debe ser un decimal no negativo con hasta 2 decimales.',
  })
  unitCostNio!: string;
}

export class CreatePurchaseDto {
  @IsUUID('4', { message: 'supplierId debe ser un UUID válido.' })
  supplierId!: string;

  @Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? value.trim() : value,
  )
  @Matches(/^\d{4}-\d{2}-\d{2}$/, {
    message: 'purchaseDate debe tener formato YYYY-MM-DD.',
  })
  purchaseDate!: string;

  @IsOptional()
  @Transform(trimNullableString)
  @IsString({ message: 'notes debe ser texto.' })
  @MaxLength(500, { message: 'notes no puede exceder 500 caracteres.' })
  notes?: string | null;

  @IsArray({ message: 'items debe ser una lista de productos.' })
  @ArrayMinSize(1, { message: 'La compra debe incluir al menos un producto.' })
  @ArrayMaxSize(50, { message: 'La compra no puede superar 50 líneas.' })
  @ValidateNested({ each: true })
  @Type(() => CreatePurchaseItemDto)
  items!: CreatePurchaseItemDto[];
}

export class CancelPurchaseDto {
  @Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? value.trim() : value,
  )
  @IsString({ message: 'reason debe ser texto.' })
  @MinLength(5, {
    message: 'El motivo de anulación es obligatorio (mínimo 5 caracteres).',
  })
  @MaxLength(500, { message: 'El motivo no puede exceder 500 caracteres.' })
  reason!: string;
}
