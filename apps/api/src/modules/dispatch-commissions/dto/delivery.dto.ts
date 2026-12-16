import { DeliveryStatus, DeliveryType, ParticipantRole } from '@prisma/client';
import { Transform, Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsBoolean,
  IsEnum,
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  IsUUID,
  Matches,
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

const trimOptionalString = ({ value }: { value: unknown }) => {
  if (value === undefined || value === null) return value;
  if (typeof value !== 'string') return value;
  const trimmed = value.trim();
  return trimmed.length === 0 ? undefined : trimmed;
};

export class DeliveryParticipantInputDto {
  @IsUUID('4', { message: 'driverId debe ser un UUID válido.' })
  driverId!: string;

  @IsOptional()
  @IsEnum(ParticipantRole, {
    message: 'participantRole debe ser PRINCIPAL, SUPPORT o SUBSTITUTE.',
  })
  participantRole?: ParticipantRole;

  @IsOptional()
  @IsString({ message: 'weight debe enviarse como decimal exacto en texto (ej. "0.5000").' })
  weight?: string;
}

export class ReplacementItemDto {
  @IsUUID('4', { message: 'productId debe ser un UUID válido.' })
  productId!: string;

  @Type(() => Number)
  @IsInt({ message: 'quantity debe ser un entero.' })
  @Min(1, { message: 'quantity debe ser >= 1.' })
  @Max(100, { message: 'quantity no puede exceder 100.' })
  quantity!: number;
}

export class AssignDeliveryDto {
  @IsUUID('4', { message: 'orderId debe ser un UUID válido.' })
  orderId!: string;

  @IsOptional()
  @IsEnum(DeliveryType, {
    message: 'deliveryType debe ser STANDARD_ORDER o DAMAGED_REPLACEMENT.',
  })
  deliveryType?: DeliveryType;

  @IsOptional()
  @IsArray({ message: 'participants debe ser un arreglo de 1 a 2 motorizados.' })
  @ArrayMinSize(1, { message: 'Debes asignar al menos 1 motorizado.' })
  @ArrayMaxSize(2, { message: 'Solo se permiten hasta 2 motorizados por entrega.' })
  @ValidateNested({ each: true })
  @Type(() => DeliveryParticipantInputDto)
  participants?: DeliveryParticipantInputDto[];

  @IsOptional()
  @IsArray({ message: 'driverIds debe ser un arreglo de 1 a 2 UUIDs de motorizados.' })
  @ArrayMinSize(1, { message: 'Debes asignar al menos 1 motorizado.' })
  @ArrayMaxSize(2, { message: 'Solo se permiten hasta 2 motorizados por entrega.' })
  @IsUUID('4', { each: true, message: 'Cada elemento de driverIds debe ser un UUID válido.' })
  driverIds?: string[];

  @IsOptional()
  @Transform(trimNullableString)
  @IsString({ message: 'reason debe ser texto.' })
  @MaxLength(500, { message: 'El motivo no puede exceder 500 caracteres.' })
  reason?: string | null;

  @IsOptional()
  @IsArray({ message: 'replacementItems debe ser una lista de cilindros a reponer.' })
  @ArrayMinSize(1, { message: 'Debes indicar al menos un cilindro a reponer.' })
  @ArrayMaxSize(20, { message: 'replacementItems no puede exceder 20 líneas.' })
  @ValidateNested({ each: true })
  @Type(() => ReplacementItemDto)
  replacementItems?: ReplacementItemDto[];

  @IsOptional()
  @IsBoolean({ message: 'confirmCapacityOverride debe ser booleano.' })
  confirmCapacityOverride?: boolean;
}

export class ReassignDeliveryDto {
  @IsOptional()
  @IsArray({ message: 'participants debe ser un arreglo de 1 a 2 motorizados.' })
  @ArrayMinSize(1, { message: 'Debes asignar al menos 1 motorizado.' })
  @ArrayMaxSize(2, { message: 'Solo se permiten hasta 2 motorizados por entrega.' })
  @ValidateNested({ each: true })
  @Type(() => DeliveryParticipantInputDto)
  participants?: DeliveryParticipantInputDto[];

  @IsOptional()
  @IsArray({ message: 'driverIds debe ser un arreglo de 1 a 2 UUIDs de motorizados.' })
  @ArrayMinSize(1, { message: 'Debes asignar al menos 1 motorizado.' })
  @ArrayMaxSize(2, { message: 'Solo se permiten hasta 2 motorizados por entrega.' })
  @IsUUID('4', { each: true, message: 'Cada elemento de driverIds debe ser un UUID válido.' })
  driverIds?: string[];

  @IsOptional()
  @Transform(trimNullableString)
  @IsString({ message: 'reason debe ser texto.' })
  @MaxLength(500, { message: 'El motivo no puede exceder 500 caracteres.' })
  reason?: string | null;

  @IsOptional()
  @IsBoolean({ message: 'confirmCapacityOverride debe ser booleano.' })
  confirmCapacityOverride?: boolean;
}

export class TransitionDeliveryDto {
  @IsEnum(DeliveryStatus, {
    message: 'toStatus debe ser IN_TRANSIT, DELIVERED o FAILED.',
  })
  @IsIn(
    [DeliveryStatus.IN_TRANSIT, DeliveryStatus.DELIVERED, DeliveryStatus.FAILED],
    { message: 'Transición permitida únicamente hacia IN_TRANSIT, DELIVERED o FAILED.' },
  )
  toStatus!: DeliveryStatus;

  @IsOptional()
  @Transform(trimNullableString)
  @IsString({ message: 'failureReason debe ser texto.' })
  @MaxLength(500, { message: 'El motivo de incidencia no puede exceder 500 caracteres.' })
  failureReason?: string | null;

  @IsOptional()
  @Transform(trimNullableString)
  @IsString({ message: 'notes debe ser texto.' })
  @MaxLength(500, { message: 'Las notas no pueden exceder 500 caracteres.' })
  notes?: string | null;
}

export class ListMyDeliveriesQueryDto {
  @IsOptional()
  @IsIn(['active', 'completed', 'all'], {
    message: 'scope debe ser active, completed o all.',
  })
  scope?: 'active' | 'completed' | 'all';

  @IsOptional()
  @Transform(trimOptionalString)
  @Matches(/^\d{4}-\d{2}-\d{2}$/, {
    message: 'dateFrom debe tener formato YYYY-MM-DD.',
  })
  dateFrom?: string;

  @IsOptional()
  @Transform(trimOptionalString)
  @Matches(/^\d{4}-\d{2}-\d{2}$/, {
    message: 'dateTo debe tener formato YYYY-MM-DD.',
  })
  dateTo?: string;

  @IsOptional()
  @Type(() => Number)
  @IsInt({ message: 'page debe ser un entero.' })
  @Min(1, { message: 'page debe ser >= 1.' })
  page?: number;

  @IsOptional()
  @Type(() => Number)
  @IsInt({ message: 'limit debe ser un entero.' })
  @Min(1, { message: 'limit debe ser >= 1.' })
  @Max(100, { message: 'limit no puede exceder 100.' })
  limit?: number;
}
