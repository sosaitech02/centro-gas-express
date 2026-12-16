import { Transform } from 'class-transformer';
import {
  IsBoolean,
  IsIn,
  IsOptional,
  IsString,
  Matches,
  MaxLength,
  MinLength,
} from 'class-validator';
import { BaseCatalogListQueryDto } from './base-catalog-list-query.dto';

const DECIMAL_2 = /^\d+(\.\d{1,2})?$/;
const upper = ({ value }: { value: unknown }) =>
  typeof value === 'string' ? value.trim().toUpperCase() : value;
const trim = ({ value }: { value: unknown }) =>
  typeof value === 'string' ? value.trim() : value;

export class CreateSizeDto {
  @IsString()
  @MinLength(1)
  @MaxLength(60)
  @Transform(trim)
  label!: string;

  /** Capacidad > 0 como string decimal exacto (máx. 2 decimales). */
  @IsString()
  @Matches(DECIMAL_2, {
    message: 'capacityValue debe ser un decimal exacto con hasta 2 decimales.',
  })
  @Transform(trim)
  capacityValue!: string;

  @IsString()
  @MinLength(1)
  @MaxLength(20)
  @Transform(upper)
  capacityUnit!: string;

  @IsOptional()
  @IsBoolean()
  isActive?: boolean;
}

export class UpdateSizeDto {
  @IsOptional()
  @IsString()
  @MinLength(1)
  @MaxLength(60)
  @Transform(trim)
  label?: string;

  @IsOptional()
  @IsString()
  @Matches(DECIMAL_2, {
    message: 'capacityValue debe ser un decimal exacto con hasta 2 decimales.',
  })
  @Transform(trim)
  capacityValue?: string;

  @IsOptional()
  @IsString()
  @MinLength(1)
  @MaxLength(20)
  @Transform(upper)
  capacityUnit?: string;

  @IsOptional()
  @IsBoolean()
  isActive?: boolean;
}

export class ListSizesQueryDto extends BaseCatalogListQueryDto {
  @IsOptional()
  @IsIn(['createdAt', 'label', 'capacityValue'])
  sortBy: 'createdAt' | 'label' | 'capacityValue' = 'createdAt';
}