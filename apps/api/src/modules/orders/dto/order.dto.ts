import {
  OrderSourceChannel,
  OrderStatus,
  PaymentMethod,
  PhoneType,
  SaleMode,
} from '@prisma/client';
import { Transform, Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsBoolean,
  IsEnum,
  IsIn,
  IsInt,
  IsNotEmpty,
  IsOptional,
  IsString,
  IsUUID,
  Matches,
  Max,
  MaxLength,
  Min,
  MinLength,
  ValidateNested,
} from 'class-validator';
import { DeliveryParticipantInputDto } from '../../dispatch-commissions/dto/delivery.dto';

const trimString = ({ value }: { value: unknown }) =>
  typeof value === 'string' ? value.trim() : value;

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

const normalizeNullableDecimalInput = ({ value }: { value: unknown }) => {
  if (value === undefined || value === null) return value;
  if (typeof value === 'number') {
    return Number.isFinite(value) ? String(value) : value;
  }
  if (typeof value !== 'string') return value;
  const trimmed = value.trim();
  return trimmed.length === 0 ? null : trimmed;
};

export class OrderItemInputDto {
  @IsUUID('4', { message: 'productId debe ser un UUID válido.' })
  productId!: string;

  @IsEnum(SaleMode, {
    message: 'fulfillmentMode debe ser EXCHANGE, FULL_SALE o STANDARD.',
  })
  fulfillmentMode!: SaleMode;

  @Type(() => Number)
  @IsInt({ message: 'quantity debe ser un número entero.' })
  @Min(1, { message: 'La cantidad mínima por línea es 1.' })
  @Max(100, { message: 'La cantidad máxima por línea es 100.' })
  quantity!: number;
}

export class InlineCustomerInputDto {
  @Transform(trimString)
  @IsString({ message: 'fullName debe ser texto.' })
  @IsNotEmpty({ message: 'El nombre del cliente es obligatorio.' })
  @MaxLength(160, { message: 'El nombre del cliente no puede exceder 160 caracteres.' })
  fullName!: string;

  @IsOptional()
  @Transform(trimNullableString)
  @IsString({ message: 'phone debe ser texto.' })
  @MaxLength(30, { message: 'El teléfono no puede exceder 30 caracteres.' })
  phone?: string | null;

  @IsOptional()
  @IsEnum(PhoneType, { message: 'phoneType debe ser MOBILE o LANDLINE.' })
  phoneType?: PhoneType;

  @IsOptional()
  @Transform(trimNullableString)
  @IsString({ message: 'notes debe ser texto.' })
  @MaxLength(1000, { message: 'Las notas no pueden exceder 1000 caracteres.' })
  notes?: string | null;
}

export class InlineLocationInputDto {
  @IsOptional()
  @Transform(trimNullableString)
  @IsUUID('4', { message: 'neighborhoodId debe ser un UUID válido.' })
  neighborhoodId?: string | null;

  @Transform(trimString)
  @IsString({ message: 'primaryAddress debe ser texto.' })
  @IsNotEmpty({ message: 'La dirección principal es obligatoria.' })
  @MinLength(4, { message: 'La dirección principal debe tener al menos 4 caracteres.' })
  @MaxLength(500, { message: 'La dirección principal no puede exceder 500 caracteres.' })
  primaryAddress!: string;

  @IsOptional()
  @Transform(trimNullableString)
  @IsString({ message: 'additionalReferences debe ser texto.' })
  @MaxLength(500, {
    message: 'Las referencias adicionales no pueden exceder 500 caracteres.',
  })
  additionalReferences?: string | null;

  @IsOptional()
  @Transform(trimNullableString)
  @IsString({ message: 'latitude debe enviarse como decimal en texto.' })
  latitude?: string | null;

  @IsOptional()
  @Transform(trimNullableString)
  @IsString({ message: 'longitude debe enviarse como decimal en texto.' })
  longitude?: string | null;

  @IsOptional()
  @Transform(trimNullableString)
  @IsString({ message: 'contactName debe ser texto.' })
  @MaxLength(120, { message: 'contactName no puede exceder 120 caracteres.' })
  contactName?: string | null;

  @IsOptional()
  @Transform(trimNullableString)
  @IsString({ message: 'contactPhone debe ser texto.' })
  @MaxLength(30, { message: 'contactPhone no puede exceder 30 caracteres.' })
  contactPhone?: string | null;

  @IsOptional()
  @Transform(trimNullableString)
  @IsString({ message: 'contactRole debe ser texto.' })
  @MaxLength(60, { message: 'contactRole no puede exceder 60 caracteres.' })
  contactRole?: string | null;

  @IsOptional()
  @IsBoolean({ message: 'confirmDuplicate debe ser booleano.' })
  confirmDuplicate?: boolean;

  @IsOptional()
  @IsBoolean({ message: 'confirmCreateDespiteDuplicate debe ser booleano.' })
  confirmCreateDespiteDuplicate?: boolean;
}

export class CreateOrderDto {
  @IsOptional()
  @IsUUID('4', { message: 'customerId debe ser un UUID válido.' })
  customerId?: string;

  @IsOptional()
  @ValidateNested()
  @Type(() => InlineCustomerInputDto)
  inlineCustomer?: InlineCustomerInputDto;

  @IsOptional()
  @IsUUID('4', { message: 'locationId debe ser un UUID válido.' })
  locationId?: string;

  @IsOptional()
  @ValidateNested()
  @Type(() => InlineLocationInputDto)
  inlineLocation?: InlineLocationInputDto;

  @IsOptional()
  @IsEnum(OrderSourceChannel, {
    message: 'sourceChannel debe ser PHONE, COUNTER u OTHER.',
  })
  sourceChannel?: OrderSourceChannel;

  @IsArray({ message: 'items debe ser un arreglo de productos.' })
  @ArrayMinSize(1, { message: 'El pedido debe contener al menos 1 producto.' })
  @ArrayMaxSize(30, { message: 'El pedido no puede exceder 30 líneas.' })
  @ValidateNested({ each: true })
  @Type(() => OrderItemInputDto)
  items!: OrderItemInputDto[];

  @IsOptional()
  @IsBoolean({ message: 'autoApprove debe ser booleano.' })
  autoApprove?: boolean;

  @IsOptional()
  @IsArray({ message: 'assignDriverIds debe ser un arreglo de 1 a 2 motorizados.' })
  @ArrayMinSize(1, { message: 'assignDriverIds debe incluir al menos 1 motorizado.' })
  @ArrayMaxSize(2, { message: 'Solo se permiten hasta 2 motorizados por entrega.' })
  @IsUUID('4', {
    each: true,
    message: 'Cada elemento de assignDriverIds debe ser un UUID válido.',
  })
  assignDriverIds?: string[];

  @IsOptional()
  @IsArray({ message: 'assignParticipants debe ser un arreglo de 1 a 2 participantes.' })
  @ArrayMinSize(1, { message: 'assignParticipants debe incluir al menos 1 participante.' })
  @ArrayMaxSize(2, { message: 'Solo se permiten hasta 2 motorizados por entrega.' })
  @ValidateNested({ each: true })
  @Type(() => DeliveryParticipantInputDto)
  assignParticipants?: DeliveryParticipantInputDto[];

  @IsOptional()
  @IsBoolean({ message: 'confirmCapacityOverride debe ser booleano.' })
  confirmCapacityOverride?: boolean;

  @IsOptional()
  @Transform(trimNullableString)
  @IsString({ message: 'locationRole debe ser texto.' })
  @MaxLength(50, { message: 'locationRole no puede exceder 50 caracteres.' })
  locationRole?: string | null;

  @IsOptional()
  @Transform(trimNullableString)
  @IsString({ message: 'locationAlias debe ser texto.' })
  @MaxLength(120, { message: 'locationAlias no puede exceder 120 caracteres.' })
  locationAlias?: string | null;

  @IsOptional()
  @IsEnum(PaymentMethod, {
    message:
      'expectedPaymentMethod debe ser CASH_NIO, CASH_USD, DEBIT_POS_NIO o DEBIT_POS_USD.',
  })
  expectedPaymentMethod?: PaymentMethod | null;

  @IsOptional()
  @Transform(normalizeNullableDecimalInput)
  @IsString({ message: 'expectedTenderAmount debe ser un monto decimal válido.' })
  @Matches(/^\d{1,10}(\.\d{1,2})?$/, {
    message:
      'expectedTenderAmount debe ser un número decimal positivo con hasta 2 decimales.',
  })
  expectedTenderAmount?: string | null;
}

export class UpdateDraftOrderDto {
  @IsOptional()
  @IsUUID('4', { message: 'locationId debe ser un UUID válido.' })
  locationId?: string;

  @IsOptional()
  @IsEnum(OrderSourceChannel, {
    message: 'sourceChannel debe ser PHONE, COUNTER u OTHER.',
  })
  sourceChannel?: OrderSourceChannel;

  @IsOptional()
  @IsEnum(PaymentMethod, {
    message:
      'expectedPaymentMethod debe ser CASH_NIO, CASH_USD, DEBIT_POS_NIO o DEBIT_POS_USD.',
  })
  expectedPaymentMethod?: PaymentMethod | null;

  @IsOptional()
  @Transform(normalizeNullableDecimalInput)
  @IsString({ message: 'expectedTenderAmount debe ser un monto decimal válido.' })
  @Matches(/^\d{1,10}(\.\d{1,2})?$/, {
    message:
      'expectedTenderAmount debe ser un número decimal positivo con hasta 2 decimales.',
  })
  expectedTenderAmount?: string | null;
}

export class ApproveOrderDto {
  @IsOptional()
  @Transform(trimNullableString)
  @IsString({ message: 'notes debe ser texto.' })
  @MaxLength(500, { message: 'notes no puede exceder 500 caracteres.' })
  notes?: string | null;
}

export class CancelOrderDto {
  @Transform(trimString)
  @IsString({ message: 'reason debe ser texto.' })
  @IsNotEmpty({ message: 'El motivo de cancelación es obligatorio.' })
  @MinLength(5, { message: 'El motivo de cancelación debe tener al menos 5 caracteres.' })
  @MaxLength(500, { message: 'El motivo de cancelación no puede exceder 500 caracteres.' })
  reason!: string;
}

export class ListOrdersQueryDto {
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

  @IsOptional()
  @IsEnum(OrderStatus, { message: 'status no es un estado de pedido válido.' })
  status?: OrderStatus;

  @IsOptional()
  @IsUUID('4', { message: 'driverId debe ser un UUID válido.' })
  driverId?: string;

  @IsOptional()
  @IsUUID('4', { message: 'customerId debe ser un UUID válido.' })
  customerId?: string;

  @IsOptional()
  @IsEnum(OrderSourceChannel, {
    message: 'sourceChannel debe ser PHONE, COUNTER u OTHER.',
  })
  sourceChannel?: OrderSourceChannel;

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
  @Transform(trimOptionalString)
  @IsString({ message: 'search debe ser texto.' })
  @MaxLength(160, { message: 'search no puede exceder 160 caracteres.' })
  search?: string;

  @IsOptional()
  @Transform(trimOptionalString)
  @IsIn(['PAID', 'UNPAID'], {
    message: 'paymentStatus debe ser PAID o UNPAID.',
  })
  paymentStatus?: 'PAID' | 'UNPAID';
}
