import { BadRequestException } from '@nestjs/common';
import { ParticipantRole, Prisma } from '@prisma/client';

const SIGNED_DECIMAL_2DP_REGEX = /^-?\d{1,10}(\.\d{1,2})?$/;

const PARTICIPANT_ROLE_PRIORITY: Record<ParticipantRole, number> = {
  [ParticipantRole.PRINCIPAL]: 0,
  [ParticipantRole.SUPPORT]: 1,
  [ParticipantRole.SUBSTITUTE]: 2,
};

export interface CommissionableItemInput {
  lineTotalNio: Prisma.Decimal;
  isCommissionableSnapshot: boolean;
}

export interface DeliveryParticipantCommissionInput {
  id: string;
  driverId: string;
  participantRole: ParticipantRole;
  weight: Prisma.Decimal;
}

export interface CalculatedCommissionShare {
  driverId: string;
  participantRole: ParticipantRole;
  weightSnapshot: Prisma.Decimal;
  amountNio: Prisma.Decimal;
}

export interface CalculatedDeliveryCommission {
  commissionableBaseNio: Prisma.Decimal;
  rateSnapshot: Prisma.Decimal;
  poolAmountNio: Prisma.Decimal;
  shares: CalculatedCommissionShare[];
}

/**
 * Parsea un monto decimal exacto CON signo (permitido únicamente en commission_adjustments,
 * RNF-DAT-05 / PROP-OQ-004). Rechaza cero (CHECK amount_nio <> 0), notación científica y >2 decimales.
 */
export function parseSignedNonZeroNioDecimal(
  raw: unknown,
  field = 'amountNio',
  errorCode = 'INVALID_ADJUSTMENT_AMOUNT',
): Prisma.Decimal {
  const normalized =
    typeof raw === 'number' && Number.isFinite(raw)
      ? String(raw)
      : typeof raw === 'string'
        ? raw.trim()
        : '';

  if (!normalized || !SIGNED_DECIMAL_2DP_REGEX.test(normalized)) {
    throw new BadRequestException({
      errorCode,
      message: `El campo ${field} debe ser un decimal exacto (positivo o negativo) con hasta 2 decimales.`,
    });
  }

  const value = new Prisma.Decimal(normalized).toDecimalPlaces(
    2,
    Prisma.Decimal.ROUND_HALF_UP,
  );

  if (value.equals(0)) {
    throw new BadRequestException({
      errorCode,
      message: `El campo ${field} no puede ser 0.00.`,
    });
  }

  return value;
}

/**
 * Calcula la base comisionable sumando únicamente las líneas del pedido con
 * isCommissionableSnapshot === true (PROP-OQ-004 / DEC-009).
 */
export function computeCommissionableBaseNio(
  items: ReadonlyArray<CommissionableItemInput>,
): Prisma.Decimal {
  const total = items.reduce((acc, item) => {
    if (!item.isCommissionableSnapshot) {
      return acc;
    }
    return acc.plus(new Prisma.Decimal(item.lineTotalNio));
  }, new Prisma.Decimal('0'));

  return total.toDecimalPlaces(2, Prisma.Decimal.ROUND_HALF_UP);
}

/**
 * Ordenamiento determinista de participantes antes del reparto de bolsa única:
 * 1) Rol (PRINCIPAL → SUPPORT → SUBSTITUTE)
 * 2) driverId ascendente
 * 3) id de participación ascendente
 */
export function sortParticipantsDeterministically<
  T extends Pick<
    DeliveryParticipantCommissionInput,
    'id' | 'driverId' | 'participantRole'
  >,
>(participants: ReadonlyArray<T>): T[] {
  return [...participants].sort((a, b) => {
    const roleDiff =
      PARTICIPANT_ROLE_PRIORITY[a.participantRole] -
      PARTICIPANT_ROLE_PRIORITY[b.participantRole];
    if (roleDiff !== 0) return roleDiff;
    const driverDiff = a.driverId.localeCompare(b.driverId);
    if (driverDiff !== 0) return driverDiff;
    return a.id.localeCompare(b.id);
  });
}

/**
 * Motor puro de comisiones en Prisma.Decimal exacto (cero float, ROUND_HALF_UP):
 * - Calcula bolsa única: pool = round2(base * rate)
 * - Reparte en orden determinista de participantes:
 *   - i = 0..n-2: share_i = round2(pool * weight_i)
 *   - último participante (n-1): share_{n-1} = pool - sum(share_0..n-2)
 *   Garantiza matemáticamente que SUM(shares) === poolAmountNio sin pérdida de centavos (PROP-OQ-004 P-02, P-06).
 */
export function calculateDeliveryCommissions(input: {
  items: ReadonlyArray<CommissionableItemInput>;
  participants: ReadonlyArray<DeliveryParticipantCommissionInput>;
  ruleRate: Prisma.Decimal;
}): CalculatedDeliveryCommission {
  const rateSnapshot = new Prisma.Decimal(input.ruleRate).toDecimalPlaces(
    4,
    Prisma.Decimal.ROUND_HALF_UP,
  );
  if (rateSnapshot.lt(0)) {
    throw new BadRequestException({
      errorCode: 'INVALID_COMMISSION_RATE',
      message: 'La tasa de comisión vigente no puede ser negativa.',
    });
  }

  const commissionableBaseNio = computeCommissionableBaseNio(input.items);

  if (commissionableBaseNio.lte(0) || input.participants.length === 0) {
    return {
      commissionableBaseNio,
      rateSnapshot,
      poolAmountNio: new Prisma.Decimal('0.00'),
      shares: [],
    };
  }

  const sorted = sortParticipantsDeterministically(input.participants);

  const weightSum = sorted.reduce(
    (acc, p) => acc.plus(new Prisma.Decimal(p.weight)),
    new Prisma.Decimal('0'),
  );
  if (!weightSum.toDecimalPlaces(4, Prisma.Decimal.ROUND_HALF_UP).equals(1)) {
    throw new BadRequestException({
      errorCode: 'INVALID_PARTICIPANT_WEIGHTS',
      message:
        'La suma de los pesos de los participantes debe ser exactamente 1.0000 para repartir la comisión.',
    });
  }

  const poolAmountNio = commissionableBaseNio
    .mul(rateSnapshot)
    .toDecimalPlaces(2, Prisma.Decimal.ROUND_HALF_UP);

  const shares: CalculatedCommissionShare[] = [];
  let allocated = new Prisma.Decimal('0.00');

  for (let i = 0; i < sorted.length; i += 1) {
    const participant = sorted[i];
    const weightSnapshot = new Prisma.Decimal(
      participant.weight,
    ).toDecimalPlaces(4, Prisma.Decimal.ROUND_HALF_UP);

    const isLast = i === sorted.length - 1;
    const amountNio = isLast
      ? poolAmountNio
          .minus(allocated)
          .toDecimalPlaces(2, Prisma.Decimal.ROUND_HALF_UP)
      : poolAmountNio
          .mul(weightSnapshot)
          .toDecimalPlaces(2, Prisma.Decimal.ROUND_HALF_UP);

    allocated = allocated.plus(amountNio);

    shares.push({
      driverId: participant.driverId,
      participantRole: participant.participantRole,
      weightSnapshot,
      amountNio,
    });
  }

  return {
    commissionableBaseNio,
    rateSnapshot,
    poolAmountNio,
    shares,
  };
}

/**
 * Parsea fechas calendario estrictas YYYY-MM-DD para cortes de liquidación (DATE).
 */
export function parseSettlementPeriodDates(
  periodStart: string,
  periodEnd: string,
): {
  startDate: Date;
  endDate: Date;
  rangeStartUtc: Date;
  rangeEndUtc: Date;
} {
  const parseDateOnly = (raw: string): Date => {
    const [y, m, d] = raw.split('-').map(Number);
    const dt = new Date(Date.UTC(y, m - 1, d, 0, 0, 0, 0));
    if (
      Number.isNaN(dt.getTime()) ||
      dt.getUTCFullYear() !== y ||
      dt.getUTCMonth() !== m - 1 ||
      dt.getUTCDate() !== d
    ) {
      throw new BadRequestException({
        errorCode: 'INVALID_DATE_FORMAT',
        message: `La fecha "${raw}" no es una fecha calendario válida (YYYY-MM-DD).`,
      });
    }
    return dt;
  };

  const startDate = parseDateOnly(periodStart);
  const endDate = parseDateOnly(periodEnd);

  if (endDate.getTime() < startDate.getTime()) {
    throw new BadRequestException({
      errorCode: 'INVALID_DATE_RANGE',
      message: 'La fecha final del período no puede ser anterior a la fecha inicial.',
    });
  }

  const rangeEndUtc = new Date(endDate.getTime());
  rangeEndUtc.setUTCHours(23, 59, 59, 999);

  return {
    startDate,
    endDate,
    rangeStartUtc: startDate,
    rangeEndUtc,
  };
}
