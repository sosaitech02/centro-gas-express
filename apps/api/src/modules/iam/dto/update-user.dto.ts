import { UserRole } from '@prisma/client';
import { Transform, Type } from 'class-transformer';
import {
  ArrayMinSize,
  IsArray,
  IsBoolean,
  IsEmail,
  IsEnum,
  IsOptional,
  IsString,
  IsUUID,
  MaxLength,
  MinLength,
  ValidateIf,
  ValidateNested,
} from 'class-validator';
import { DriverProfileInputDto } from './create-user.dto';

export class UpdateUserDto {
  @IsOptional()
  @IsString()
  @MinLength(2, { message: 'El nombre completo debe tener al menos 2 caracteres.' })
  @MaxLength(160)
  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
  fullName?: string;

  @IsOptional()
  @ValidateIf((_o, v) => v !== null && v !== '')
  @IsEmail({}, { message: 'El correo electrónico no tiene un formato válido.' })
  @MaxLength(160)
  @Transform(({ value }) => (typeof value === 'string' ? value.trim().toLowerCase() : value))
  email?: string | null;

  @IsOptional()
  @IsEnum(UserRole, { message: 'El rol debe ser GENERAL_ADMIN, ACCOUNTING o DRIVER.' })
  role?: UserRole;

  @IsOptional()
  @IsBoolean({ message: 'isActive debe ser booleano.' })
  isActive?: boolean;

  @IsOptional()
  @ValidateNested()
  @Type(() => DriverProfileInputDto)
  driverProfile?: DriverProfileInputDto;

  @IsOptional()
  @IsArray()
  @ArrayMinSize(1, { message: 'El usuario debe pertenecer al menos a un establecimiento.' })
  @IsUUID('all', { each: true, message: 'Cada establishmentId debe ser un UUID válido.' })
  establishmentIds?: string[];
}
