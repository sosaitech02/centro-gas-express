import { UserRole } from '@prisma/client';
import { Transform, Type } from 'class-transformer';
import {
  IsBoolean,
  IsEnum,
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  Max,
  MaxLength,
  Min,
} from 'class-validator';

const ALLOWED_SORT_FIELDS = ['createdAt', 'fullName', 'username', 'role'] as const;
export type UserSortField = (typeof ALLOWED_SORT_FIELDS)[number];

export class ListUsersQueryDto {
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
  @MaxLength(100)
  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
  search?: string;

  @IsOptional()
  @IsEnum(UserRole, { message: 'role debe ser GENERAL_ADMIN, ACCOUNTING o DRIVER.' })
  role?: UserRole;

  @IsOptional()
  @Transform(({ value }) => {
    if (value === 'true' || value === true) return true;
    if (value === 'false' || value === false) return false;
    return value;
  })
  @IsBoolean({ message: 'isActive debe ser true o false.' })
  isActive?: boolean;

  @IsOptional()
  @IsIn(ALLOWED_SORT_FIELDS, {
    message: `sortBy debe ser uno de: ${ALLOWED_SORT_FIELDS.join(', ')}.`,
  })
  sortBy: UserSortField = 'createdAt';

  @IsOptional()
  @IsIn(['asc', 'desc'], { message: 'sortOrder debe ser asc o desc.' })
  sortOrder: 'asc' | 'desc' = 'desc';
}
