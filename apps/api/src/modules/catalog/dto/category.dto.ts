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
const upper = ({ value }: { value: unknown }) =>
  typeof value === 'string' ? value.trim().toUpperCase() : value;

export class CreateCategoryDto {
  @IsString()
  @MinLength(2)
  @MaxLength(120)
  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
  name!: string;

  @IsString()
  @Matches(CODE_PATTERN, {
    message: 'code debe tener 2-40 caracteres alfanuméricos, guion o guion bajo.',
  })
  @Transform(upper)
  code!: string;

  @IsOptional()
  @IsBoolean()
  isActive?: boolean;
}

export class UpdateCategoryDto {
  @IsOptional()
  @IsString()
  @MinLength(2)
  @MaxLength(120)
  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
  name?: string;

  @IsOptional()
  @IsString()
  @Matches(CODE_PATTERN, {
    message: 'code debe tener 2-40 caracteres alfanuméricos, guion o guion bajo.',
  })
  @Transform(upper)
  code?: string;

  @IsOptional()
  @IsBoolean()
  isActive?: boolean;
}

export class ListCategoriesQueryDto extends BaseCatalogListQueryDto {
  @IsOptional()
  @IsIn(['createdAt', 'name', 'code'])
  sortBy: 'createdAt' | 'name' | 'code' = 'createdAt';
}