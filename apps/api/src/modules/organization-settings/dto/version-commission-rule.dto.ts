import { Transform } from 'class-transformer';
import { IsString, Matches } from 'class-validator';

const DECIMAL_4 = /^\d+(\.\d{1,4})?$/;

export class VersionCommissionRuleDto {
  /**
   * Tasa de comisión versionada. Se recibe como string decimal exacto.
   * El reparto multi-motorizado NO forma parte de este contrato (decisión pendiente).
   */
  @IsString({ message: 'rate debe ser un string decimal exacto.' })
  @Matches(DECIMAL_4, {
    message: 'rate debe ser un decimal exacto con hasta 4 decimales (ej. "0.1000").',
  })
  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
  rate!: string;
}