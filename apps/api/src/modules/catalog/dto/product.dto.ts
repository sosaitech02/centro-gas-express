import { Transform } from 'class-transformer';
import {
  IsBoolean,
  IsIn,
  IsOptional,
  IsString,
  IsUUID,
  Matches,
  MaxLength,
  MinLength,
} from 'class-validator';
import { BaseCatalogListQueryDto } from './base-catalog-list-query.dto';

const SKU_PATTERN = /^[A-Za-z0-9._-]{2,60}$/;
const HEX_PATTERN = /^#[0-9A-Fa-f]{6}$/;
const upper = ({ value }: { value: unknown }) =>
  typeof value === 'string' ? value.trim().toUpperCase() : value;
const trim = ({ value }: { value: unknown }) =>
  typeof value === 'string' ? value.trim() : value;

export class CreateProductDto {
  @IsString()
  @Matches(SKU_PATTERN, {
    message: 'sku debe tener 2-60 caracteres alfanuméricos, punto, guion o guion bajo.',
  })
  @Transform(upper)
  sku!: string;

  @IsString()
  @MinLength(2)
  @MaxLength(160)
  @Transform(trim)
  name!: string;

  @IsUUID('all', { message: 'categoryId debe ser un UUID válido.' })
  categoryId!: string;

  @IsOptional()
  @IsUUID('all', { message: 'brandId debe ser un UUID válido.' })
  brandId?: string | null;

  @IsOptional()
  @IsUUID('all', { message: 'sizeId debe ser un UUID válido.' })
  sizeId?: string | null;

  @IsOptional()
  @IsString()
  @Matches(HEX_PATTERN, {
    message: 'colorOverride debe tener formato hexadecimal #RRGGBB.',
  })
  @Transform(trim)
  colorOverride?: string | null;

  @IsOptional()
  @IsBoolean()
  isCommissionable?: boolean;

  @IsOptional()
  @IsBoolean()
  tracksEmptyReturn?: boolean;

  @IsOptional()
  @IsBoolean()
  consumesMotoCapacity?: boolean;

  @IsOptional()
  @IsBoolean()
  isActive?: boolean;
}

export class UpdateProductDto {
  @IsOptional()
  @IsString()
  @Matches(SKU_PATTERN, {
    message: 'sku debe tener 2-60 caracteres alfanuméricos, punto, guion o guion bajo.',
  })
  @Transform(upper)
  sku?: string;

  @IsOptional()
  @IsString()
  @MinLength(2)
  @MaxLength(160)
  @Transform(trim)
  name?: string;

  @IsOptional()
  @IsUUID('all', { message: 'categoryId debe ser un UUID válido.' })
  categoryId?: string;

  @IsOptional()
  @IsUUID('all', { message: 'brandId debe ser un UUID válido.' })
  brandId?: string | null;

  @IsOptional()
  @IsUUID('all', { message: 'sizeId debe ser un UUID válido.' })
  sizeId?: string | null;

  @IsOptional()
  @IsString()
  @Matches(HEX_PATTERN, {
    message: 'colorOverride debe tener formato hexadecimal #RRGGBB.',
  })
  @Transform(trim)
  colorOverride?: string | null;

  @IsOptional()
  @IsBoolean()
  isCommissionable?: boolean;

  @IsOptional()
  @IsBoolean()
  tracksEmptyReturn?: boolean;

  @IsOptional()
  @IsBoolean()
  consumesMotoCapacity?: boolean;

  @IsOptional()
  @IsBoolean()
  isActive?: boolean;
}

export class ListProductsQueryDto extends BaseCatalogListQueryDto {
  @IsOptional()
  @IsUUID('all', { message: 'categoryId debe ser un UUID válido.' })
  categoryId?: string;

  @IsOptional()
  @IsUUID('all', { message: 'brandId debe ser un UUID válido.' })
  brandId?: string;

  @IsOptional()
  @IsUUID('all', { message: 'sizeId debe ser un UUID válido.' })
  sizeId?: string;

  @IsOptional()
  @Transform(({ value }) => {
    if (value === 'true' || value === true) return true;
    if (value === 'false' || value === false) return false;
    return value;
  })
  @IsBoolean({ message: 'isCommissionable debe ser true o false.' })
  isCommissionable?: boolean;

  @IsOptional()
  @IsIn(['createdAt', 'name', 'sku', 'updatedAt'])
  sortBy: 'createdAt' | 'name' | 'sku' | 'updatedAt' = 'createdAt';
}