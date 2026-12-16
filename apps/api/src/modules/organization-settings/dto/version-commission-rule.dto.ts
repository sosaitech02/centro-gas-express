import { Transform, Type } from 'class-transformer';
import {
  IsOptional,
  IsString,
  Matches,
  ValidateNested,
} from 'class-validator';

const DECIMAL_4 = /^\d+(\.\d{1,4})?$/;
const POLICY_PATTERN = /^[A-Za-z0-9_]{1,30}$/;
const upper = ({ value }: { value: unknown }) =>
  typeof value === 'string' ? value.trim().toUpperCase() : value;
const trim = ({ value }: { value: unknown }) =>
  typeof value === 'string' ? value.trim() : value;

export class CommissionWeightsDto {
  @IsString({ message: 'defaultTwoDriverWeights.PRINCIPAL debe ser un string decimal.' })
  @Matches(DECIMAL_4, {
    message: 'defaultTwoDriverWeights.PRINCIPAL debe tener hasta 4 decimales.',
  })
  @Transform(trim)
  PRINCIPAL!: string;

  @IsString({ message: 'defaultTwoDriverWeights.SUPPORT debe ser un string decimal.' })
  @Matches(DECIMAL_4, {
    message: 'defaultTwoDriverWeights.SUPPORT debe tener hasta 4 decimales.',
  })
  @Transform(trim)
  SUPPORT!: string;
}

export class VersionCommissionRuleDto {
  /** Tasa de comisión versionada (bolsa única). String decimal exacto. */
  @IsString({ message: 'rate debe ser un string decimal exacto.' })
  @Matches(DECIMAL_4, {
    message: 'rate debe ser un decimal exacto con hasta 4 decimales (ej. "0.1000").',
  })
  @Transform(trim)
  rate!: string;

  /**
   * Política de reparto. Si se omite junto con los pesos, se conserva la vigente
   * (carry-forward). Valores canónicos usados por CGE: `EQUAL_50_50` y `CUSTOM_WEIGHTS`.
   */
  @IsOptional()
  @IsString()
  @Matches(POLICY_PATTERN, {
    message: 'splitPolicy debe tener 1-30 caracteres alfanuméricos o guion bajo.',
  })
  @Transform(upper)
  splitPolicy?: string;

  /**
   * Pesos para 2 motorizados. Ambos deben ser > 0 y sumar exactamente 1.0000.
   * Si se omiten, se conservan los de la regla vigente.
   */
  @IsOptional()
  @ValidateNested()
  @Type(() => CommissionWeightsDto)
  defaultTwoDriverWeights?: CommissionWeightsDto;
}