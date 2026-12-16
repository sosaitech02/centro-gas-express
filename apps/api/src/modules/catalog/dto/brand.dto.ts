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

const CODE_PATTERN = /^[A-Za-z0-9_-]{2,40}$/;
const HEX_PATTERN = /^#[0-9A-Fa-f]{6}$/;
const upper = ({ value }: { value: unknown }) =>
  typeof value === 'string' ? value.trim().toUpperCase() : value;
const trim = ({ value }: { value: unknown }) =>
  typeof value === 'string' ? value.trim() : value;

export class CreateBrandDto {
  @IsString()
  @MinLength(2)
  @MaxLength(100)
  @Transform(trim)
  name!: string;

  @IsString()
  @Matches(CODE_PATTERN, {
    message: 'code debe tener 2-40 caracteres alfanuméricos, guion o guion bajo.',
  })
  @Transform(upper)
  code!: string;

  @IsOptional()
  @IsString()
  @MaxLength(40)
  @Transform(trim)
  defaultColorName?: string | null;

  /** Capa 3 del design system: color del chip de cilindro (#RRGGBB). */
  @IsOptional()
  @IsString()
  @Matches(HEX_PATTERN, {
    message: 'defaultColorHex debe tener formato hexadecimal #RRGGBB.',
  })
  @Transform(trim)
  defaultColorHex?: string | null;

  @IsOptional()
  @IsBoolean()
  isActive?: boolean;
}

export class UpdateBrandDto {
  @IsOptional()
  @IsString()
  @MinLength(2)
  @MaxLength(100)
  @Transform(trim)
  name?: string;

  @IsOptional()
  @IsString()
  @Matches(CODE_PATTERN, {
    message: 'code debe tener 2-40 caracteres alfanuméricos, guion o guion bajo.',
  })
  @Transform(upper)
  code?: string;

  @IsOptional()
  @IsString()
  @MaxLength(40)
  @Transform(trim)
  defaultColorName?: string | null;

  @IsOptional()
  @IsString()
  @Matches(HEX_PATTERN, {
    message: 'defaultColorHex debe tener formato hexadecimal #RRGGBB.',
  })
  @Transform(trim)
  defaultColorHex?: string | null;

  @IsOptional()
  @IsBoolean()
  isActive?: boolean;
}

export class ListBrandsQueryDto extends BaseCatalogListQueryDto {
  @IsOptional()
  @IsIn(['createdAt', 'name', 'code'])
  sortBy: 'createdAt' | 'name' | 'code' = 'createdAt';
}