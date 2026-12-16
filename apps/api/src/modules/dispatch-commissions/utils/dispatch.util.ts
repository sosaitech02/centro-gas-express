import { BadRequestException } from '@nestjs/common';
import { ParticipantRole, Prisma } from '@prisma/client';
import { parseExactDecimal } from '../../../common/utils/decimal.util';

export interface NormalizedParticipantSpec {
  driverId: string;
  participantRole: ParticipantRole;
  weight: Prisma.Decimal;
}

export interface DualDeliveryDurations {
  totalDurationSeconds: number;
  transitDurationSeconds: number;
  assignedToDeliveredSeconds: number;
  inTransitToDeliveredSeconds: number;
}

export interface DriverCapacitySnapshot {
  driverId: string;
  driverCode: string;
  fullName: string;
  motoCylinderCapacity: number | null;
  activeCylinderLoad: number;
  availableCapacity: number | null;
}

export interface CapacityEvaluationResult {
  exceeded: boolean;
  orderCylinderLoad: number;
  combinedAvailableCapacity: number | null;
  driverBreakdown: Array<
    DriverCapacitySnapshot & {
      allocatedOrderLoad: number;
      projectedLoad: number;
      exceedsIndividual: boolean;
    }
  >;
}

/**
 * Calcula las dos duraciones obligatorias de entrega (DEC-008):
 * 1) Asignado -> Entregado (totalDurationSeconds / assignedToDeliveredSeconds)
 * 2) En camino -> Entregado (transitDurationSeconds / inTransitToDeliveredSeconds)
 */
export function computeDualDeliveryDurations(
  assignedAt: Date,
  inTransitAt: Date,
  deliveredAt: Date,
): DualDeliveryDurations {
  const totalSec = Math.max(
    0,
    Math.round((deliveredAt.getTime() - assignedAt.getTime()) / 1000),
  );
  const transitSec = Math.max(
    0,
    Math.round((deliveredAt.getTime() - inTransitAt.getTime()) / 1000),
  );
  return {
    totalDurationSeconds: totalSec,
    transitDurationSeconds: transitSec,
    assignedToDeliveredSeconds: totalSec,
    inTransitToDeliveredSeconds: transitSec,
  };
}

/**
 * Calcula la carga efectiva de cilindros que aporta una entrega activa a cada participante.
 * Para 1 motorizado: carga completa. Para 2 motorizados: techo equitativo ceil(total / participantes).
 */
export function computePerDriverActiveShare(
  orderCylinderLoad: number,
  participantCount: number,
): number {
  if (orderCylinderLoad <= 0) return 0;
  const divisor = Math.max(1, participantCount);
  return Math.ceil(orderCylinderLoad / divisor);
}

/**
 * Evalúa si el/los motorizado(s) pueden absorber la carga de cilindros del pedido.
 * - 1 motorizado: activeLoad + orderLoad <= motoCylinderCapacity (si capacidad está definida).
 * - 2 motorizados: cada motorizado debe tener saldo >= 0 y la suma de capacidades disponibles
 *   debe cubrir orderCylinderLoad (si alguno tiene capacidad ilimitada null, la suma es suficiente).
 */
export function evaluateDriversCapacity(
  orderCylinderLoad: number,
  drivers: DriverCapacitySnapshot[],
): CapacityEvaluationResult {
  const share = computePerDriverActiveShare(orderCylinderLoad, drivers.length);

  if (drivers.length === 1) {
    const d = drivers[0];
    const projectedLoad = d.activeCylinderLoad + orderCylinderLoad;
    const exceedsIndividual =
      orderCylinderLoad > 0 &&
      d.motoCylinderCapacity !== null &&
      projectedLoad > d.motoCylinderCapacity;
    return {
      exceeded: exceedsIndividual,
      orderCylinderLoad,
      combinedAvailableCapacity: d.availableCapacity,
      driverBreakdown: [
        {
          ...d,
          allocatedOrderLoad: orderCylinderLoad,
          projectedLoad,
          exceedsIndividual,
        },
      ],
    };
  }

  // 2 motorizados: evaluar capacidad combinada disponible y evitar sobrecarga previa
  const anyUnbounded = drivers.some((d) => d.motoCylinderCapacity === null);
  const combinedAvailable = anyUnbounded
    ? null
    : drivers.reduce(
        (acc, d) =>
          acc + Math.max(0, (d.motoCylinderCapacity ?? 0) - d.activeCylinderLoad),
        0,
      );

  const anyAlreadyOverloaded = drivers.some(
    (d) =>
      d.motoCylinderCapacity !== null &&
      d.activeCylinderLoad > d.motoCylinderCapacity,
  );

  // Distribución greedy para reporte informativo (el sobrante se reparte según espacio libre)
  let remainingToAssign = orderCylinderLoad;
  const breakdown = drivers.map((d, idx) => {
    let allocated = 0;
    if (orderCylinderLoad > 0) {
      if (d.motoCylinderCapacity === null) {
        allocated = idx === drivers.length - 1 ? remainingToAssign : Math.min(share, remainingToAssign);
      } else {
        const free = Math.max(0, d.motoCylinderCapacity - d.activeCylinderLoad);
        allocated =
          idx === drivers.length - 1
            ? remainingToAssign
            : Math.min(free, remainingToAssign);
      }
      remainingToAssign = Math.max(0, remainingToAssign - allocated);
    }
    const projectedLoad = d.activeCylinderLoad + allocated;
    const exceedsIndividual =
      orderCylinderLoad > 0 &&
      d.motoCylinderCapacity !== null &&
      projectedLoad > d.motoCylinderCapacity;

    return {
      ...d,
      allocatedOrderLoad: allocated,
      projectedLoad,
      exceedsIndividual,
    };
  });

  const exceeded =
    orderCylinderLoad > 0 &&
    (anyAlreadyOverloaded ||
      (combinedAvailable !== null && combinedAvailable < orderCylinderLoad));

  return {
    exceeded,
    orderCylinderLoad,
    combinedAvailableCapacity: combinedAvailable,
    driverBreakdown: breakdown,
  };
}

/**
 * Normaliza y valida 1 o 2 participantes de entrega (sin duplicados, suma exacta = 1.0000).
 * Si no se especifican pesos, toma el reparto por defecto de la regla de comisión vigente
 * (1.0000 para 1 motorizado; defaultTwoDriverWeights o 0.5000/0.5000 para 2 motorizados).
 */
export function normalizeDeliveryParticipants(
  input: {
    participants?: Array<{
      driverId: string;
      participantRole?: ParticipantRole;
      weight?: string;
    }>;
    driverIds?: string[];
  },
  defaultTwoDriverWeights?: { PRINCIPAL?: number | string; SUPPORT?: number | string } | null,
): NormalizedParticipantSpec[] {
  const rawList: Array<{
    driverId: string;
    participantRole?: ParticipantRole;
    weight?: string;
  }> =
    input.participants && input.participants.length > 0
      ? input.participants
      : input.driverIds && input.driverIds.length > 0
        ? input.driverIds.map((driverId) => ({ driverId }))
        : [];

  if (rawList.length < 1 || rawList.length > 2) {
    throw new BadRequestException({
      errorCode: 'INVALID_PARTICIPANT_COUNT',
      message: 'Debes asignar entre 1 y 2 motorizados para la entrega.',
    });
  }

  const uniqueIds = new Set(rawList.map((p) => p.driverId));
  if (uniqueIds.size !== rawList.length) {
    throw new BadRequestException({
      errorCode: 'DUPLICATE_DELIVERY_DRIVER',
      message: 'No puedes asignar al mismo motorizado dos veces en la misma entrega.',
    });
  }

  const anyWeightProvided = rawList.some((p) => p.weight !== undefined);
  const allWeightsProvided = rawList.every((p) => p.weight !== undefined);
  if (anyWeightProvided && !allWeightsProvided) {
    throw new BadRequestException({
      errorCode: 'INVALID_PARTICIPANT_WEIGHTS',
      message:
        'Si personalizas los pesos de reparto, debes indicar el peso exacto de cada participante.',
    });
  }

  if (rawList.length === 1) {
    const single = rawList[0];
    const weight = single.weight
      ? parseExactDecimal(single.weight, {
          field: 'weight',
          errorCode: 'INVALID_PARTICIPANT_WEIGHTS',
          maxScale: 4,
          min: '0.0001',
          max: '1',
        })
      : new Prisma.Decimal('1.0000');

    if (!weight.equals(new Prisma.Decimal('1'))) {
      throw new BadRequestException({
        errorCode: 'INVALID_PARTICIPANT_WEIGHTS',
        message: 'Cuando participa un solo motorizado, el peso debe ser exactamente 1.0000.',
      });
    }

    return [
      {
        driverId: single.driverId,
        participantRole: single.participantRole ?? ParticipantRole.PRINCIPAL,
        weight: new Prisma.Decimal(weight.toFixed(4)),
      },
    ];
  }

  // 2 motorizados
  const defaultPrincipalRaw = defaultTwoDriverWeights?.PRINCIPAL ?? '0.5000';
  const defaultSupportRaw = defaultTwoDriverWeights?.SUPPORT ?? '0.5000';
  const defaultPrincipal = new Prisma.Decimal(String(defaultPrincipalRaw));
  const defaultSupport = new Prisma.Decimal(String(defaultSupportRaw));
  const fallbackValid =
    defaultPrincipal.gt(0) &&
    defaultSupport.gt(0) &&
    defaultPrincipal.plus(defaultSupport).equals(new Prisma.Decimal('1'));

  const normalized: NormalizedParticipantSpec[] = rawList.map((item, idx) => {
    const role =
      item.participantRole ??
      (idx === 0 ? ParticipantRole.PRINCIPAL : ParticipantRole.SUPPORT);
    const weight = item.weight
      ? parseExactDecimal(item.weight, {
          field: 'weight',
          errorCode: 'INVALID_PARTICIPANT_WEIGHTS',
          maxScale: 4,
          min: '0.0001',
          max: '0.9999',
        })
      : fallbackValid
        ? idx === 0
          ? new Prisma.Decimal(defaultPrincipal.toFixed(4))
          : new Prisma.Decimal(defaultSupport.toFixed(4))
        : new Prisma.Decimal('0.5000');

    return {
      driverId: item.driverId,
      participantRole: role,
      weight: new Prisma.Decimal(weight.toFixed(4)),
    };
  });

  const weightSum = normalized.reduce(
    (acc, p) => acc.plus(p.weight),
    new Prisma.Decimal('0'),
  );
  if (!weightSum.equals(new Prisma.Decimal('1'))) {
    throw new BadRequestException({
      errorCode: 'INVALID_PARTICIPANT_WEIGHTS',
      message: 'La suma de los pesos de reparto de los participantes debe ser exactamente 1.0000.',
    });
  }

  return normalized;
}

/**
 * Parsea un rango de fechas ISO YYYY-MM-DD (UTC inclusivo) validando consistencia.
 */
export function parseOptionalDateRange(
  dateFrom?: string,
  dateTo?: string,
): { gte?: Date; lte?: Date } | undefined {
  if (!dateFrom && !dateTo) return undefined;

  const parseStrict = (raw: string, endOfDay: boolean): Date => {
    const [y, m, d] = raw.split('-').map(Number);
    const dt = endOfDay
      ? new Date(Date.UTC(y, m - 1, d, 23, 59, 59, 999))
      : new Date(Date.UTC(y, m - 1, d, 0, 0, 0, 0));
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

  const gte = dateFrom ? parseStrict(dateFrom, false) : undefined;
  const lte = dateTo ? parseStrict(dateTo, true) : undefined;

  if (gte && lte && gte.getTime() > lte.getTime()) {
    throw new BadRequestException({
      errorCode: 'INVALID_DATE_RANGE',
      message: 'La fecha inicial no puede ser posterior a la fecha final.',
    });
  }

  return { ...(gte ? { gte } : {}), ...(lte ? { lte } : {}) };
}
