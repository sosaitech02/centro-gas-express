import { Transform } from 'class-transformer';
import { IsString, Matches } from 'class-validator';

const DECIMAL_4 = /^\d+(\.\d{1,4})?$/;

export class VersionExchangeRateDto {
  /** Tipo de cambio manual USD → NIO como string decimal exacto (estrictamente > 0). */
  @IsString({ message: 'rate debe ser un string decimal exacto.' })
  @Matches(DECIMAL_4, {
    message: 'rate debe ser un decimal exacto con hasta 4 decimales (ej. "36.6200").',
  })
  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
  rate!: string;
}