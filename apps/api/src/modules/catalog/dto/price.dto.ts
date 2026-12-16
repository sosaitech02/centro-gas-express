import { Transform, Type } from 'class-transformer';
import { IsEnum, IsInt, IsOptional, IsString, Matches, Max, Min } from 'class-validator';
import { SaleMode } from '@prisma/client';

const DECIMAL_2 = /^\d+(\.\d{1,2})?$/;
const trim = ({ value }: { value: unknown }) =>
  typeof value === 'string' ? value.trim() : value;

export class VersionPriceDto {
  @IsEnum(SaleMode, {
    message: 'saleMode debe ser EXCHANGE, FULL_SALE o STANDARD.',
  })
  saleMode!: SaleMode;

  /** Monto exacto >= 0 con hasta 2 decimales (DECIMAL(12,2)). */
  @IsString()
  @Matches(DECIMAL_2, {
    message: 'unitPriceNio debe ser un decimal exacto con hasta 2 decimales.',
  })
  @Transform(trim)
  unitPriceNio!: string;
}

export class ListPricesQueryDto {
  @IsOptional()
  @Type(() => Number)
  @IsInt({ message: 'page debe ser un número entero.' })
  @Min(1)
  page = 1;

  @IsOptional()
  @Type(() => Number)
  @IsInt({ message: 'limit debe ser un número entero.' })
  @Min(1)
  @Max(100)
  limit = 20;

  @IsOptional()
  @IsEnum(SaleMode, {
    message: 'saleMode debe ser EXCHANGE, FULL_SALE o STANDARD.',
  })
  saleMode?: SaleMode;
}