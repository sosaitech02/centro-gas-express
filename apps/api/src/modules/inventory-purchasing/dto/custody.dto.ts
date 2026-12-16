import { StockCondition } from '@prisma/client';
import { Transform, Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsBoolean,
  IsEnum,
  IsInt,
  IsOptional,
  IsString,
  IsUUID,
  Max,
  MaxLength,
  Min,
  ValidateNested,
} from 'class-validator';

const trimNullableString = ({ value }: { value: unknown }) => {
  if (value === undefined || value === null) return value;
  if (typeof value !== 'string') return value;
  const trimmed = value.trim();
  return trimmed.length === 0 ? null : trimmed;
};

export class ListDriverCustodyQueryDto {
  @IsOptional()
  @IsUUID('4', { message: 'driverId debe ser un UUID válido.' })
  driverId?: string;

  @IsOptional()
  @IsUUID('4', { message: 'productId debe ser un UUID válido.' })
  productId?: string;

  @IsOptional()
  @IsEnum(StockCondition, {
    message: 'stockCondition debe ser FULL, EMPTY, DAMAGED_LEAK o STANDARD.',
  })
  stockCondition?: StockCondition;

  @IsOptional()
  @Type(() => Number)
  @IsInt({ message: 'movementsPage debe ser un entero.' })
  @Min(1, { message: 'movementsPage debe ser >= 1.' })
  movementsPage?: number;

  @IsOptional()
  @Type(() => Number)
  @IsInt({ message: 'movementsLimit debe ser un entero.' })
  @Min(1, { message: 'movementsLimit debe ser >= 1.' })
  @Max(100, { message: 'movementsLimit no puede exceder 100.' })
  movementsLimit?: number;
}

export class LoadCustodyItemDto {
  @IsUUID('4', { message: 'productId debe ser un UUID válido.' })
  productId!: string;

  @IsOptional()
  @IsEnum(StockCondition, {
    message: 'stockCondition debe ser FULL o STANDARD.',
  })
  stockCondition?: StockCondition;

  @Type(() => Number)
  @IsInt({ message: 'quantity debe ser un entero.' })
  @Min(1, { message: 'quantity debe ser >= 1.' })
  @Max(1000, { message: 'quantity no puede exceder 1000 por línea.' })
  quantity!: number;
}

export class LoadDriverCustodyDto {
  @IsUUID('4', { message: 'driverId debe ser un UUID válido.' })
  driverId!: string;

  @IsArray({ message: 'items debe ser una lista de productos a cargar.' })
  @ArrayMinSize(1, { message: 'Debes indicar al menos un producto a cargar.' })
  @ArrayMaxSize(50, { message: 'No puedes cargar más de 50 líneas a la vez.' })
  @ValidateNested({ each: true })
  @Type(() => LoadCustodyItemDto)
  items!: LoadCustodyItemDto[];

  @IsOptional()
  @IsBoolean({ message: 'confirmCapacityOverride debe ser booleano.' })
  confirmCapacityOverride?: boolean;

  @IsOptional()
  @Transform(trimNullableString)
  @IsString({ message: 'notes debe ser texto.' })
  @MaxLength(500, { message: 'notes no puede exceder 500 caracteres.' })
  notes?: string | null;
}

export class ReturnCustodyItemDto {
  @IsUUID('4', { message: 'productId debe ser un UUID válido.' })
  productId!: string;

  @IsEnum(StockCondition, {
    message: 'stockCondition debe ser FULL, EMPTY, DAMAGED_LEAK o STANDARD.',
  })
  stockCondition!: StockCondition;

  @Type(() => Number)
  @IsInt({ message: 'quantity debe ser un entero.' })
  @Min(1, { message: 'quantity debe ser >= 1.' })
  @Max(1000, { message: 'quantity no puede exceder 1000 por línea.' })
  quantity!: number;
}

export class ReturnDriverCustodyDto {
  @IsUUID('4', { message: 'driverId debe ser un UUID válido.' })
  driverId!: string;

  @IsArray({ message: 'items debe ser una lista de productos a retornar.' })
  @ArrayMinSize(1, { message: 'Debes indicar al menos un producto a retornar.' })
  @ArrayMaxSize(50, { message: 'No puedes retornar más de 50 líneas a la vez.' })
  @ValidateNested({ each: true })
  @Type(() => ReturnCustodyItemDto)
  items!: ReturnCustodyItemDto[];

  @IsOptional()
  @Transform(trimNullableString)
  @IsString({ message: 'notes debe ser texto.' })
  @MaxLength(500, { message: 'notes no puede exceder 500 caracteres.' })
  notes?: string | null;
}
