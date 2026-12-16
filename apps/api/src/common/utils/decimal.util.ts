import { BadRequestException } from '@nestjs/common';
import { Prisma } from '@prisma/client';

export interface DecimalRule {
  /** Nombre del campo tal como se expone en el error. */
  field: string;
  errorCode: string;
  /** Escala máxima permitida (número de decimales). */
  maxScale: number;
  /** Límite inferior inclusivo. */
  min?: string;
  /** Límite superior inclusivo. */
  max?: string;
}

/**
 * Convierte un string decimal exacto a Prisma.Decimal sin pasar por IEEE-754.
 * Rechaza notación científica, signos, separadores de miles y exceso de escala.
 */
export function parseExactDecimal(raw: unknown, rule: DecimalRule): Prisma.Decimal {
  if (typeof raw !== 'string' || !/^\d+(\.\d+)?$/.test(raw.trim())) {
    throw new BadRequestException({
      errorCode: rule.errorCode,
      message: `El campo ${rule.field} debe ser un decimal exacto sin signo ni notación científica.`,
    });
  }

  const value = new Prisma.Decimal(raw.trim());

  if (value.decimalPlaces() > rule.maxScale) {
    throw new BadRequestException({
      errorCode: rule.errorCode,
      message: `El campo ${rule.field} admite como máximo ${rule.maxScale} decimales.`,
    });
  }

  if (rule.min !== undefined && value.lt(new Prisma.Decimal(rule.min))) {
    throw new BadRequestException({
      errorCode: rule.errorCode,
      message: `El campo ${rule.field} debe ser mayor o igual a ${rule.min}.`,
    });
  }

  if (rule.max !== undefined && value.gt(new Prisma.Decimal(rule.max))) {
    throw new BadRequestException({
      errorCode: rule.errorCode,
      message: `El campo ${rule.field} debe ser menor o igual a ${rule.max}.`,
    });
  }

  return value;
}