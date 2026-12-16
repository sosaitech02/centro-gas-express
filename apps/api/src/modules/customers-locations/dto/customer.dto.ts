import { PhoneType } from '@prisma/client';
import { Transform, Type } from 'class-transformer';
import {
  ArrayMaxSize,
  IsArray,
  IsBoolean,
  IsEnum,
  IsIn,
  IsInt,
  IsNotEmpty,
  IsOptional,
  IsString,
  IsUUID,
  Max,
  MaxLength,
  Min,
  ValidateNested,
} from 'class-validator';

const trimString = ({ value }: { value: unknown }) =>
  typeof value === 'string' ? value.trim() : value;

const trimNullableString = ({ value }: { value: unknown }) => {
  if (value === null || value === undefined) return value;
  if (typeof value !== 'string') return value;
  const trimmed = value.trim();
  return trimmed.length === 0 ? null : trimmed;
};

export class CustomerPhoneInputDto {
  @IsString({ message: 'rawPhone debe ser texto.' })
  @IsNotEmpty({ message: 'El número de teléfono es obligatorio.' })
  @MaxLength(30, { message: 'El teléfono no puede exceder 30 caracteres.' })
  @Transform(trimString)
  rawPhone!: string;

  @IsOptional()
  @IsEnum(PhoneType, { message: 'phoneType debe ser MOBILE, LANDLINE o OTHER.' })
  phoneType?: PhoneType;

  @IsOptional()
  @IsBoolean({ message: 'isPrimary debe ser booleano.' })
  isPrimary?: boolean;
}

export class CustomerLocationLinkInputDto {
  @IsUUID('4', { message: 'locationId debe ser un UUID válido.' })
  locationId!: string;

  @IsOptional()
  @IsString({ message: 'roleInLocation debe ser texto.' })
  @MaxLength(50, { message: 'roleInLocation no puede exceder 50 caracteres.' })
  @Transform(trimString)
  roleInLocation?: string;

  @IsOptional()
  @IsString({ message: 'operationalAlias debe ser texto.' })
  @MaxLength(120, { message: 'operationalAlias no puede exceder 120 caracteres.' })
  @Transform(trimNullableString)
  operationalAlias?: string | null;

  @IsOptional()
  @IsBoolean({ message: 'isPrimary debe ser booleano.' })
  isPrimary?: boolean;
}

export class CreateCustomerDto {
  @IsString({ message: 'fullName debe ser texto.' })
  @IsNotEmpty({ message: 'El nombre del cliente es obligatorio.' })
  @MaxLength(160, { message: 'El nombre del cliente no puede exceder 160 caracteres.' })
  @Transform(trimString)
  fullName!: string;

  @IsOptional()
  @IsString({ message: 'notes debe ser texto.' })
  @MaxLength(1000, { message: 'Las notas no pueden exceder 1000 caracteres.' })
  @Transform(trimNullableString)
  notes?: string | null;

  @IsOptional()
  @IsArray({ message: 'phones debe ser un arreglo de teléfonos.' })
  @ArrayMaxSize(10, { message: 'Un cliente puede tener como máximo 10 teléfonos.' })
  @ValidateNested({ each: true })
  @Type(() => CustomerPhoneInputDto)
  phones?: CustomerPhoneInputDto[];

  @IsOptional()
  @IsArray({ message: 'locations debe ser un arreglo de asociaciones de ubicación.' })
  @ArrayMaxSize(20, { message: 'No se pueden asociar más de 20 ubicaciones a la vez.' })
  @ValidateNested({ each: true })
  @Type(() => CustomerLocationLinkInputDto)
  locations?: CustomerLocationLinkInputDto[];
}

export class UpdateCustomerDto {
  @IsOptional()
  @IsString({ message: 'fullName debe ser texto.' })
  @IsNotEmpty({ message: 'El nombre del cliente no puede quedar vacío.' })
  @MaxLength(160, { message: 'El nombre del cliente no puede exceder 160 caracteres.' })
  @Transform(trimString)
  fullName?: string;

  @IsOptional()
  @IsString({ message: 'notes debe ser texto.' })
  @MaxLength(1000, { message: 'Las notas no pueden exceder 1000 caracteres.' })
  @Transform(trimNullableString)
  notes?: string | null;

  @IsOptional()
  @IsArray({ message: 'phones debe ser un arreglo de teléfonos.' })
  @ArrayMaxSize(10, { message: 'Un cliente puede tener como máximo 10 teléfonos.' })
  @ValidateNested({ each: true })
  @Type(() => CustomerPhoneInputDto)
  phones?: CustomerPhoneInputDto[];

  @IsOptional()
  @IsArray({ message: 'locations debe ser un arreglo de asociaciones de ubicación.' })
  @ArrayMaxSize(20, { message: 'No se pueden asociar más de 20 ubicaciones a la vez.' })
  @ValidateNested({ each: true })
  @Type(() => CustomerLocationLinkInputDto)
  locations?: CustomerLocationLinkInputDto[];
}

export class ListCustomersQueryDto {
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
  @MaxLength(120)
  @Transform(trimString)
  search?: string;

  @IsOptional()
  @Transform(({ value }) => {
    if (value === 'true' || value === true) return true;
    if (value === 'false' || value === false) return false;
    return value;
  })
  @IsBoolean({ message: 'isActive debe ser true o false.' })
  isActive?: boolean;

  @IsOptional()
  @IsIn(['fullName', 'customerCode', 'createdAt'], {
    message: 'sortBy debe ser fullName, customerCode o createdAt.',
  })
  sortBy: 'fullName' | 'customerCode' | 'createdAt' = 'createdAt';

  @IsOptional()
  @IsIn(['asc', 'desc'], { message: 'sortOrder debe ser asc o desc.' })
  sortOrder: 'asc' | 'desc' = 'desc';
}
