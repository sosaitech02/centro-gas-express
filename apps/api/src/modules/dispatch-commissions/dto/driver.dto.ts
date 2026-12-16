import { Transform, Type } from 'class-transformer';
import {
  IsBoolean,
  IsInt,
  IsOptional,
  IsString,
  Max,
  MaxLength,
  Min,
} from 'class-validator';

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

const parseOptionalQueryBoolean = ({ value }: { value: unknown }) => {
  if (value === undefined || value === null || value === '') return undefined;
  if (typeof value === 'boolean') return value;
  if (value === 'true') return true;
  if (value === 'false') return false;
  return value;
};

export class ListDriversQueryDto {
  @IsOptional()
  @Transform(parseOptionalQueryBoolean)
  @IsBoolean({ message: 'isActive debe ser booleano (true o false).' })
  isActive?: boolean;

  @IsOptional()
  @Transform(trimOptionalString)
  @IsString({ message: 'search debe ser texto.' })
  @MaxLength(120, { message: 'search no puede exceder 120 caracteres.' })
  search?: string;
}

export class UpdateDriverDto {
  @IsOptional()
  @Transform(trimNullableString)
  @IsString({ message: 'vehiclePlate debe ser texto.' })
  @MaxLength(30, { message: 'La placa no puede exceder 30 caracteres.' })
  vehiclePlate?: string | null;

  @IsOptional()
  @Type(() => Number)
  @IsInt({ message: 'motoCylinderCapacity debe ser un número entero.' })
  @Min(1, { message: 'La capacidad mínima de moto es 1 cilindro.' })
  @Max(50, { message: 'La capacidad máxima de moto permitida es 50 cilindros.' })
  motoCylinderCapacity?: number | null;

  @IsOptional()
  @IsBoolean({ message: 'isActive debe ser booleano.' })
  isActive?: boolean;
}
