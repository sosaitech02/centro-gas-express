import { Transform, Type } from 'class-transformer';
import {
  IsIn,
  IsInt,
  IsISO8601,
  IsOptional,
  IsString,
  IsUUID,
  Max,
  MaxLength,
  Min,
} from 'class-validator';

export type AuditEventCategory = 'SECURITY' | 'OPERATIONAL';

export class ListAuditLogsQueryDto {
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
  @MaxLength(40)
  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
  module?: string;

  @IsOptional()
  @IsString()
  @MaxLength(60)
  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
  action?: string;

  @IsOptional()
  @IsString()
  @MaxLength(50)
  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
  entityType?: string;

  @IsOptional()
  @IsUUID('all', { message: 'entityId debe ser un UUID válido.' })
  entityId?: string;

  @IsOptional()
  @IsUUID('all', { message: 'actorUserId debe ser un UUID válido.' })
  actorUserId?: string;

  @IsOptional()
  @IsString()
  @MaxLength(30)
  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
  actorRole?: string;

  @IsOptional()
  @IsIn(['SECURITY', 'OPERATIONAL'], {
    message: 'category debe ser SECURITY u OPERATIONAL.',
  })
  category?: AuditEventCategory;

  @IsOptional()
  @IsISO8601({}, { message: 'dateFrom debe ser una fecha ISO-8601 o YYYY-MM-DD válida.' })
  dateFrom?: string;

  @IsOptional()
  @IsISO8601({}, { message: 'dateTo debe ser una fecha ISO-8601 o YYYY-MM-DD válida.' })
  dateTo?: string;

  @IsOptional()
  @IsString()
  @MaxLength(100)
  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
  search?: string;

  @IsOptional()
  @IsIn(['asc', 'desc'], { message: 'sortOrder debe ser asc o desc.' })
  sortOrder: 'asc' | 'desc' = 'desc';
}
