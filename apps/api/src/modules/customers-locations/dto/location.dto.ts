import { LocationStatus } from '@prisma/client';
import { Transform, Type } from 'class-transformer';
import {
  IsBoolean,
  IsEnum,
  IsIn,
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

const trimNullableString = ({ value }: { value: unknown }) => {
  if (value === null || value === undefined) return value;
  if (typeof value !== 'string') return value;
  const trimmed = value.trim();
  return trimmed.length === 0 ? null : trimmed;
};

const COORD_PATTERN = /^-?\d{1,3}(?:\.\d{1,6})?$/;

export class ListLocationsQueryDto {
  @IsOptional()
  @Type(() => Number)
  @IsInt({ message: 'page debe ser un número entero.' })
  @Min(1, { message: 'page debe ser mayor o igual a 1.' })
  page = 1;

  @IsOptional()
  @Type(() => Number)
  @IsInt({ message: 'limit debe ser un número entero.' })
  @Min(1, { message: 'limit debe ser mayor o igual a 1.' })
  @Max(100, { message: 'limit no puede exceder 100 registros por página.' })
  limit = 20;

  @IsOptional()
  @IsString()
  @MaxLength(200)
  @Transform(trimString)
  search?: string;

  @IsOptional()
  @IsUUID('4', { message: 'neighborhoodId debe ser un UUID válido.' })
  neighborhoodId?: string;

  @IsOptional()
  @IsEnum(LocationStatus, { message: 'status debe ser ACTIVE, INACTIVE o MERGED.' })
  status?: LocationStatus;

  @IsOptional()
  @IsIn(['asc', 'desc'], { message: 'sortOrder debe ser asc o desc.' })
  sortOrder: 'asc' | 'desc' = 'desc';
}

export class MatchSearchLocationsDto {
  @IsOptional()
  @IsString({ message: 'phone debe ser texto.' })
  @MaxLength(30, { message: 'phone no puede exceder 30 caracteres.' })
  @Transform(trimNullableString)
  phone?: string | null;

  @IsOptional()
  @IsUUID('4', { message: 'neighborhoodId debe ser un UUID válido.' })
  neighborhoodId?: string | null;

  @IsOptional()
  @IsString({ message: 'primaryAddress debe ser texto.' })
  @MaxLength(500, { message: 'primaryAddress no puede exceder 500 caracteres.' })
  @Transform(trimNullableString)
  primaryAddress?: string | null;

  @IsOptional()
  @IsString({ message: 'additionalReferences debe ser texto.' })
  @MaxLength(500, { message: 'additionalReferences no puede exceder 500 caracteres.' })
  @Transform(trimNullableString)
  additionalReferences?: string | null;

  @IsOptional()
  @IsString({ message: 'latitude debe ser un string decimal.' })
  @Matches(COORD_PATTERN, { message: 'latitude debe tener hasta 6 decimales (ej. "12.437900").' })
  @Transform(trimNullableString)
  latitude?: string | null;

  @IsOptional()
  @IsString({ message: 'longitude debe ser un string decimal.' })
  @Matches(COORD_PATTERN, { message: 'longitude debe tener hasta 6 decimales (ej. "-86.878000").' })
  @Transform(trimNullableString)
  longitude?: string | null;

  @IsOptional()
  @Type(() => Number)
  @IsInt({ message: 'limit debe ser un número entero.' })
  @Min(1, { message: 'limit debe ser al menos 1.' })
  @Max(25, { message: 'limit no puede exceder 25 candidatos.' })
  limit = 10;
}

export class CreateLocationDto {
  @IsOptional()
  @IsUUID('4', { message: 'neighborhoodId debe ser un UUID válido.' })
  neighborhoodId?: string | null;

  @IsString({ message: 'primaryAddress debe ser texto.' })
  @IsNotEmpty({ message: 'La dirección principal es obligatoria.' })
  @MinLength(4, { message: 'La dirección principal debe tener al menos 4 caracteres.' })
  @MaxLength(500, { message: 'La dirección principal no puede exceder 500 caracteres.' })
  @Transform(trimString)
  primaryAddress!: string;

  @IsOptional()
  @IsString({ message: 'additionalReferences debe ser texto.' })
  @MaxLength(500, { message: 'Las referencias adicionales no pueden exceder 500 caracteres.' })
  @Transform(trimNullableString)
  additionalReferences?: string | null;

  @IsOptional()
  @IsString({ message: 'latitude debe ser un string decimal.' })
  @Matches(COORD_PATTERN, { message: 'latitude debe tener hasta 6 decimales.' })
  @Transform(trimNullableString)
  latitude?: string | null;

  @IsOptional()
  @IsString({ message: 'longitude debe ser un string decimal.' })
  @Matches(COORD_PATTERN, { message: 'longitude debe tener hasta 6 decimales.' })
  @Transform(trimNullableString)
  longitude?: string | null;

  @IsOptional()
  @IsString({ message: 'contactName debe ser texto.' })
  @MaxLength(120, { message: 'contactName no puede exceder 120 caracteres.' })
  @Transform(trimNullableString)
  contactName?: string | null;

  @IsOptional()
  @IsString({ message: 'contactPhone debe ser texto.' })
  @MaxLength(30, { message: 'contactPhone no puede exceder 30 caracteres.' })
  @Transform(trimNullableString)
  contactPhone?: string | null;

  @IsOptional()
  @IsString({ message: 'contactRole debe ser texto.' })
  @MaxLength(60, { message: 'contactRole no puede exceder 60 caracteres.' })
  @Transform(trimNullableString)
  contactRole?: string | null;

  @IsOptional()
  @IsBoolean({ message: 'confirmCreateDespiteDuplicate debe ser booleano.' })
  confirmCreateDespiteDuplicate?: boolean;
}

export class UpdateLocationDto {
  @IsOptional()
  @IsUUID('4', { message: 'neighborhoodId debe ser un UUID válido.' })
  neighborhoodId?: string | null;

  @IsOptional()
  @IsString({ message: 'primaryAddress debe ser texto.' })
  @IsNotEmpty({ message: 'La dirección principal no puede quedar vacía.' })
  @MinLength(4, { message: 'La dirección principal debe tener al menos 4 caracteres.' })
  @MaxLength(500, { message: 'La dirección principal no puede exceder 500 caracteres.' })
  @Transform(trimString)
  primaryAddress?: string;

  @IsOptional()
  @IsString({ message: 'additionalReferences debe ser texto.' })
  @MaxLength(500, { message: 'Las referencias adicionales no pueden exceder 500 caracteres.' })
  @Transform(trimNullableString)
  additionalReferences?: string | null;

  @IsOptional()
  @IsString({ message: 'latitude debe ser un string decimal.' })
  @Matches(COORD_PATTERN, { message: 'latitude debe tener hasta 6 decimales.' })
  @Transform(trimNullableString)
  latitude?: string | null;

  @IsOptional()
  @IsString({ message: 'longitude debe ser un string decimal.' })
  @Matches(COORD_PATTERN, { message: 'longitude debe tener hasta 6 decimales.' })
  @Transform(trimNullableString)
  longitude?: string | null;

  @IsOptional()
  @IsString({ message: 'contactName debe ser texto.' })
  @MaxLength(120, { message: 'contactName no puede exceder 120 caracteres.' })
  @Transform(trimNullableString)
  contactName?: string | null;

  @IsOptional()
  @IsString({ message: 'contactPhone debe ser texto.' })
  @MaxLength(30, { message: 'contactPhone no puede exceder 30 caracteres.' })
  @Transform(trimNullableString)
  contactPhone?: string | null;

  @IsOptional()
  @IsString({ message: 'contactRole debe ser texto.' })
  @MaxLength(60, { message: 'contactRole no puede exceder 60 caracteres.' })
  @Transform(trimNullableString)
  contactRole?: string | null;

  @IsOptional()
  @IsIn(['ACTIVE', 'INACTIVE'], {
    message: 'status solo puede cambiarse entre ACTIVE e INACTIVE.',
  })
  status?: 'ACTIVE' | 'INACTIVE';
}

export class MergeLocationsDto {
  @IsUUID('4', { message: 'sourceLocationId debe ser un UUID válido.' })
  sourceLocationId!: string;

  @IsUUID('4', { message: 'targetLocationId debe ser un UUID válido.' })
  targetLocationId!: string;

  @IsString({ message: 'reason debe ser texto.' })
  @IsNotEmpty({ message: 'El motivo de fusión es obligatorio.' })
  @MinLength(5, { message: 'El motivo de fusión debe tener al menos 5 caracteres.' })
  @MaxLength(500, { message: 'El motivo de fusión no puede exceder 500 caracteres.' })
  @Transform(trimString)
  reason!: string;
}
