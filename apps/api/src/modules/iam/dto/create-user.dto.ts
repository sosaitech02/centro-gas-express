import { UserRole } from '@prisma/client';
import { Transform, Type } from 'class-transformer';
import {
  IsArray,
  IsEmail,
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
  ValidateIf,
  ValidateNested,
} from 'class-validator';

export class DriverProfileInputDto {
  @IsOptional()
  @IsString()
  @MinLength(2)
  @MaxLength(40)
  @Transform(({ value }) => (typeof value === 'string' ? value.trim().toUpperCase() : value))
  driverCode?: string;

  @IsOptional()
  @ValidateIf((_o, v) => v !== null && v !== '')
  @IsString()
  @MaxLength(30)
  @Transform(({ value }) => (typeof value === 'string' ? value.trim().toUpperCase() : value))
  vehiclePlate?: string | null;

  @IsOptional()
  @ValidateIf((_o, v) => v !== null)
  @Type(() => Number)
  @IsInt({ message: 'La capacidad de la moto debe ser un entero positivo.' })
  @Min(1, { message: 'La capacidad de la moto debe ser al menos 1 cilindro.' })
  @Max(50, { message: 'La capacidad de la moto no puede exceder 50 cilindros.' })
  motoCylinderCapacity?: number | null;
}

export class CreateUserDto {
  @IsString()
  @MinLength(3, { message: 'El nombre de usuario debe tener al menos 3 caracteres.' })
  @MaxLength(60)
  @Matches(/^[a-zA-Z0-9._-]+$/, {
    message: 'El nombre de usuario solo puede contener letras, números, puntos, guiones y guion bajo.',
  })
  @Transform(({ value }) => (typeof value === 'string' ? value.trim().toLowerCase() : value))
  username!: string;

  @IsOptional()
  @ValidateIf((_o, v) => v !== null && v !== '')
  @IsEmail({}, { message: 'El correo electrónico no tiene un formato válido.' })
  @MaxLength(160)
  @Transform(({ value }) => (typeof value === 'string' ? value.trim().toLowerCase() : value))
  email?: string | null;

  @IsString()
  @MinLength(2, { message: 'El nombre completo debe tener al menos 2 caracteres.' })
  @MaxLength(160)
  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
  fullName!: string;

  @IsEnum(UserRole, { message: 'El rol debe ser GENERAL_ADMIN, ACCOUNTING o DRIVER.' })
  role!: UserRole;

  @IsOptional()
  @IsString()
  @MinLength(8, { message: 'La contraseña temporal debe tener al menos 8 caracteres.' })
  @MaxLength(128)
  @Matches(/^(?=.*[A-Z])(?=.*\d).+$/, {
    message: 'La contraseña temporal debe incluir al menos una letra mayúscula y un número.',
  })
  temporaryPassword?: string;

  @IsOptional()
  @ValidateNested()
  @Type(() => DriverProfileInputDto)
  driverProfile?: DriverProfileInputDto;

  @IsOptional()
  @IsArray()
  @IsUUID('all', { each: true, message: 'Cada establishmentId debe ser un UUID válido.' })
  establishmentIds?: string[];
}
