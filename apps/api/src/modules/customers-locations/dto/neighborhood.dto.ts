import { Transform, Type } from 'class-transformer';
import {
  ArrayMaxSize,
  IsArray,
  IsBoolean,
  IsIn,
  IsInt,
  IsNotEmpty,
  IsOptional,
  IsString,
  Max,
  MaxLength,
  Min,
} from 'class-validator';

const trimString = ({ value }: { value: unknown }) =>
  typeof value === 'string' ? value.trim() : value;

export class CreateNeighborhoodDto {
  @IsString({ message: 'name debe ser texto.' })
  @IsNotEmpty({ message: 'El nombre del barrio es obligatorio.' })
  @MaxLength(120, { message: 'El nombre del barrio no puede exceder 120 caracteres.' })
  @Transform(trimString)
  name!: string;

  @IsOptional()
  @IsString({ message: 'municipality debe ser texto.' })
  @IsNotEmpty({ message: 'municipality no puede estar vacío.' })
  @MaxLength(80, { message: 'municipality no puede exceder 80 caracteres.' })
  @Transform(trimString)
  municipality?: string;

  @IsOptional()
  @IsArray({ message: 'aliases debe ser una lista de textos.' })
  @ArrayMaxSize(20, { message: 'Un barrio admite como máximo 20 alias.' })
  @IsString({ each: true, message: 'Cada alias debe ser texto.' })
  @MaxLength(120, { each: true, message: 'Cada alias no puede exceder 120 caracteres.' })
  aliases?: string[];
}

export class UpdateNeighborhoodDto {
  @IsOptional()
  @IsString({ message: 'name debe ser texto.' })
  @IsNotEmpty({ message: 'El nombre del barrio no puede quedar vacío.' })
  @MaxLength(120, { message: 'El nombre del barrio no puede exceder 120 caracteres.' })
  @Transform(trimString)
  name?: string;

  @IsOptional()
  @IsString({ message: 'municipality debe ser texto.' })
  @IsNotEmpty({ message: 'municipality no puede estar vacío.' })
  @MaxLength(80, { message: 'municipality no puede exceder 80 caracteres.' })
  @Transform(trimString)
  municipality?: string;

  @IsOptional()
  @IsArray({ message: 'aliases debe ser una lista de textos.' })
  @ArrayMaxSize(20, { message: 'Un barrio admite como máximo 20 alias.' })
  @IsString({ each: true, message: 'Cada alias debe ser texto.' })
  @MaxLength(120, { each: true, message: 'Cada alias no puede exceder 120 caracteres.' })
  aliases?: string[];

  @IsOptional()
  @IsBoolean({ message: 'isActive debe ser booleano.' })
  isActive?: boolean;
}

export class ListNeighborhoodsQueryDto {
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
  limit = 50;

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
  @IsIn(['asc', 'desc'], { message: 'sortOrder debe ser asc o desc.' })
  sortOrder: 'asc' | 'desc' = 'asc';
}
